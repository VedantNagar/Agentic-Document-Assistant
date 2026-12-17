#!/bin/sh
# Runs inside the "backup" container (see docker-compose.yml). Don't start it
# yourself: use backup.cmd / backup.sh and restore.cmd / restore.sh, which also
# stop the backend. ChromaDB lives inside the backend, and copying its files
# while it writes to them could give a broken backup.
#
# One backup is one file with everything that can't be made again:
#   database.dump   accounts, workspaces, chats, facts, corrections
#   storage/        the uploaded PDFs
#   chroma/         the passages and their vectors
#   info.txt        when it was made, and what should be inside
set -eu

DB=agenticai
export PGHOST=postgres PGUSER=postgres
KEEP="${BACKUP_KEEP:-7}"
WORK=$(mktemp -d)
part=""
halfway=""
finish() {
    rm -rf "$WORK"
    [ -z "$part" ] || rm -f "$part"
    [ -z "$halfway" ] || echo "ERROR: the restore stopped halfway. Run it again, or restore the newest before-restore-... file." >&2
}
trap finish EXIT
trap 'exit 1' INT TERM

say() { echo "  $*"; }
fail() { echo "ERROR: $*" >&2; exit 1; }
ask() { psql -XtAq -v ON_ERROR_STOP=1 -d "${2:-$DB}" -c "$1"; }

# What is in a database, as one line. Compared after a restore.
contents() {
    if [ -z "$(ask "select to_regclass('public.users')" "$1")" ]; then
        echo "empty"
        return
    fi
    line=""
    for table in users workspaces documents chats messages facts corrections; do
        # An older backup may not have the newer tables yet.
        [ -n "$(ask "select to_regclass('public.$table')" "$1")" ] || continue
        line="$line$(ask "select count(*) from $table" "$1") $table, "
    done
    echo "${line%, }"
}

count_pdfs() { find "$1" -type f | wc -l | tr -d ' '; }

# Stopping the backend would leave a document that is being read unfinished.
# One that has been "processing" for hours is stuck anyway and mustn't block
# backups forever.
check() {
    [ -n "$(ask "select to_regclass('public.documents')")" ] || return 0
    busy=$(ask "select count(*) from documents where status in ('uploaded', 'processing') and created_at > now() - interval '2 hours'")
    [ "$busy" = 0 ] || fail "$busy document(s) are still being read after an upload. Try again when they are ready."
}

backup() {
    prefix=$1
    name="$prefix-$(date +%Y-%m-%d_%H-%M-%S).tar.gz"
    say "Saving the database, PDFs and search data..."
    pg_dump -Fc -d "$DB" -f "$WORK/database.dump"
    {
        echo "made: $(date '+%Y-%m-%d %H:%M %Z')"
        echo "database: $(contents "$DB")"
        echo "pdfs: $(count_pdfs /data/storage)"
    } > "$WORK/info.txt"

    # Written under another name first, so a half-written file never looks like a backup.
    part="/backups/.$name.part"
    tar -czf "$part" -C "$WORK" info.txt database.dump -C /data storage chroma
    gzip -t "$part"
    mv "$part" "/backups/$name"
    part=""
    say "Saved: $name ($(du -h "/backups/$name" | cut -f1))"
    sed 's/^/    /' "$WORK/info.txt"

    # Delete old ones only after the new one is complete. Copies made before a
    # restore are kept, as they may be the only ones of that state.
    if [ "$prefix" = backup ]; then
        ls -1 /backups/backup-*.tar.gz | sort -r | tail -n "+$((KEEP + 1))" | while read -r old; do
            rm -f "$old"
            say "Deleted an old one: $(basename "$old")"
        done
    fi
}

# Unpack a backup and make sure that it is complete, before anything is changed.
unpack() {
    file="/backups/$1"
    [ -f "$file" ] || { list; fail "There is no backup named \"$1\"."; }
    tar -xzf "$file" -C "$WORK" || fail "This file is damaged. Nothing was changed."
    for item in info.txt database.dump storage chroma; do
        [ -e "$WORK/$item" ] || fail "This is not a complete backup: $item is missing. Nothing was changed."
    done
    pg_restore -l "$WORK/database.dump" > /dev/null || fail "The database in this file is damaged. Nothing was changed."
    [ "$(count_pdfs "$WORK/storage")" = "$(sed -n 's/^pdfs: //p' "$WORK/info.txt")" ] ||
        fail "PDFs are missing in this file. Nothing was changed."
}

inspect() {
    unpack "$1"
    echo "This backup contains:"
    sed 's/^/    /' "$WORK/info.txt"
    echo "The app now contains:"
    echo "    database: $(contents "$DB")"
    echo "    pdfs: $(count_pdfs /data/storage)"
}

restore() {
    unpack "$1"
    # Into a second database first: if this fails, the current one is untouched.
    say "Restoring the database..."
    ask "drop database if exists ${DB}_new" postgres
    ask "create database ${DB}_new" postgres
    pg_restore --exit-on-error --no-owner -d "${DB}_new" "$WORK/database.dump"
    expected=$(sed -n 's/^database: //p' "$WORK/info.txt")
    found=$(contents "${DB}_new")
    [ "$found" = "$expected" ] || fail "Expected \"$expected\" but found \"$found\". Nothing was changed."

    say "Restoring the PDFs and search data..."
    halfway=yes
    for folder in storage chroma; do
        find "/data/$folder" -mindepth 1 -delete
        cp -a "$WORK/$folder/." "/data/$folder/"
    done
    ask "drop database $DB with (force)" postgres
    ask "alter database ${DB}_new rename to $DB" postgres
    halfway=""
    say "Restored: $found, $(count_pdfs /data/storage) PDF(s)"
}

list() {
    echo "Backups:"
    ls -1 /backups/*.tar.gz 2> /dev/null | sed 's#.*/#    #' || true
}

case "${1:-}" in
    check) check ;;
    backup) backup backup ;;
    safety) backup before-restore ;;
    inspect) inspect "${2:?name of the backup}" ;;
    restore) restore "${2:?name of the backup}" ;;
    list) list ;;
    *) fail "Use scripts/backup or scripts/restore instead of this." ;;
esac
