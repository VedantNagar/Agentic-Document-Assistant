from abc import ABC, abstractmethod
from typing import BinaryIO


class StorageService(ABC):

    @abstractmethod
    def save(self, file, storage_key: str) -> None:
        pass

    @abstractmethod
    def delete(self, storage_key: str) -> None:
        pass

    @abstractmethod
    def exists(self, storage_key: str) -> bool:
        pass

    @abstractmethod
    def open(self, storage_key: str) -> BinaryIO:
        """Open a stored file for reading. Raises FileNotFoundError if missing."""
        pass