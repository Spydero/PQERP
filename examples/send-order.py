"""Send a PQERP v1 JSON file, signing the exact bytes sent over HTTPS."""
import argparse
import base64
import hashlib
import hmac
import os
from pathlib import Path
import urllib.request
from urllib.parse import urlsplit


def send(url, payload, credential):
    target = urlsplit(url)
    if target.scheme != "https" and not (target.scheme == "http" and target.hostname in ("localhost", "127.0.0.1")):
        raise ValueError("Use an HTTPS endpoint.")
    digest = hmac.new(credential.encode(), payload, hashlib.sha256).digest()
    headers = {"Content-Type": "application/json", "X-PQERP-Signature": base64.b64encode(digest).decode()}
    request = urllib.request.Request(url, data=payload, headers=headers, method="POST")
    with urllib.request.urlopen(request, timeout=15) as response:
        return response.read().decode()


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("endpoint")
    parser.add_argument("order_file", type=Path)
    args = parser.parse_args()
    print(send(args.endpoint, args.order_file.read_bytes(), os.environ["PQERP_SENDER_KEY"]))
