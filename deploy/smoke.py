"""Check the exact HTTPS origin. Fail on redirects and unexpected responses."""
import json
import ssl
import sys
import time
from http.client import HTTPSConnection
from urllib.parse import urlsplit


def probe(origin: str, endpoint: str, expected: str) -> None:
    url = urlsplit(origin)
    if (url.scheme != "https" or url.username or not url.hostname or url.path not in {"", "/"}
            or url.query or url.fragment):
        raise ValueError("Set an HTTPS origin without a path")
    connection = HTTPSConnection(url.hostname, url.port, timeout=12, context=ssl.create_default_context())
    try:
        connection.request("GET", f"/api/v1/{endpoint}", headers={"Cache-Control": "no-cache"})
        response = connection.getresponse()
        if response.status != 200 or json.loads(response.read(4096)) != {"status": expected}:
            raise ValueError(f"{endpoint} failed with HTTP {response.status}")
        sys.stdout.write(f"{endpoint} 200 {expected}\n")
    finally:
        connection.close()


def smoke(origin: str) -> None:
    for attempt in range(6):
        try:
            probe(origin, "health", "alive")
            probe(origin, "ready", "ready")
            return
        except (OSError, ValueError):
            if attempt == 5:
                raise
            time.sleep(5)


if __name__ == "__main__":
    smoke(sys.argv[1])
