"""Download only pinned public CSVs; verify content before exposing to training.

python -m training.fetch_sources --output training/raw
No third-party scripts, model pickles or credentials are downloaded.
"""
import argparse
import hashlib
import os
from pathlib import Path
import tempfile
from urllib.request import urlopen
from training.corpus import SOURCES


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    args.output.mkdir(parents=True, exist_ok=True)
    for name, source in SOURCES.items():
        url = f"https://huggingface.co/datasets/{source['repository']}/resolve/{source['revision']}/{source['file']}"
        target = args.output / f"{name}.csv"
        if target.exists() and hashlib.sha256(target.read_bytes()).hexdigest() == source["sha256"]:
            print(f"Verified cached {name}")
            continue
        temporary = None
        try:
            digest = hashlib.sha256()
            with tempfile.NamedTemporaryFile(dir=args.output, delete=False) as file:
                temporary = Path(file.name)
                with urlopen(url, timeout=60) as response:
                    size = 0
                    while chunk := response.read(1024 * 1024):
                        size += len(chunk)
                        if size > 100 * 1024 * 1024:
                            raise ValueError("Dataset exceeds download size limit")
                        digest.update(chunk)
                        file.write(chunk)
            if digest.hexdigest() != source["sha256"]:
                raise ValueError(f"Checksum mismatch for {name}; do not train on this download")
            os.replace(temporary, target)
            print(f"Verified {name}: {size} bytes")
        finally:
            if temporary and temporary.exists():
                temporary.unlink()

if __name__ == "__main__":
    main()
