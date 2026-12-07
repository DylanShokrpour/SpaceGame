"""Open the desktop preview at a stable origin so browser saves survive relaunches."""
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from http.client import HTTPException
from pathlib import Path
from urllib.request import ProxyHandler, build_opener
import os
import socket

PORT = 58451
PORTS = range(PORT, PORT + 5)
PORT_FILE = Path(os.environ.get("LOCALAPPDATA", Path.home())) / "PlanetParade" / "preview-port.txt"


class PreviewServer(ThreadingHTTPServer):
    def server_bind(self):
        self.allow_reuse_address = False
        if hasattr(socket, "SO_EXCLUSIVEADDRUSE"):
            self.socket.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
        super().server_bind()


class PreviewHandler(SimpleHTTPRequestHandler):
    def end_headers(self):
        # Local edits must not reuse an incompatible cached script.
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()


def main():
    os.chdir(Path(__file__).resolve().parent)
    try:
        preferred = int(PORT_FILE.read_text())
    except (ValueError, OSError):
        preferred = PORT
    if preferred not in PORTS:
        preferred = PORT

    index = Path("index.html").read_bytes()
    opener = build_opener(ProxyHandler({}))
    for port in dict.fromkeys([preferred, *PORTS]):
        url = f"http://127.0.0.1:{port}/"
        try:
            server = PreviewServer(("127.0.0.1", port), PreviewHandler)
        except OSError:
            try:
                with opener.open(url + "index.html", timeout=1) as page:
                    if page.read(len(index) + 1) != index:
                        continue
            except (OSError, HTTPException):
                print(f"Port {port} is unavailable. Trying the next address.")
                continue
            server = None  # An existing server is already serving this game.

        try:
            PORT_FILE.parent.mkdir(parents=True, exist_ok=True)
            PORT_FILE.write_text(str(port))
        except OSError:
            print("Could not remember the port for next time.")
        print(f"Planet Parade: {url}", flush=True)
        if server is None:
            os.startfile(url)
            return
        with server:
            print("Keep this window open while playing.")
            os.startfile(url)
            server.serve_forever()
        return
    raise SystemExit("No local preview port is available (58451 through 58455).")


if __name__ == "__main__":
    main()
