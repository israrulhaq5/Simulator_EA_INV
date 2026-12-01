#!/usr/bin/env python3
"""Tiny read-only Modbus TCP simulator for bench testing the pilot app."""
import argparse
import math
import socketserver
import struct
import time


def recv_exact(sock, n):
    data = b""
    while len(data) < n:
        part = sock.recv(n-len(data))
        if not part:
            raise ConnectionError("Client disconnected")
        data += part
    return data


def current_register(address):
    t = time.time()
    values = {
        0: int(2300 + 25 * math.sin(t / 17.0)),       # voltage x 0.1
        1: int(850 + 40 * math.sin(t / 11.0)),        # current x 0.01
        2: int(175 + 20 * math.sin(t / 13.0)),        # power x 0.1 kW
        3: int(5000 + 5 * math.sin(t / 19.0)),        # frequency x 0.01
        4: 0,                                         # energy high word
        5: 12345 + int((t % 3600) / 3600 * 5)         # energy low word
    }
    return values.get(address, 0)


class Handler(socketserver.BaseRequestHandler):
    def handle(self):
        sock = self.request
        sock.settimeout(3)
        try:
            header = recv_exact(sock, 7)
            tid, protocol, length, unit = struct.unpack(">HHHB", header)
            if protocol != 0 or length < 2:
                return
            pdu = recv_exact(sock, length-1)
            function, address, quantity = struct.unpack(">BHH", pdu[:5])
            if function not in (3, 4) or quantity < 1 or quantity > 125:
                response_pdu = bytes([function | 0x80, 3])
            else:
                regs = [current_register(address+i) for i in range(quantity)]
                payload = struct.pack(">" + ("H"*quantity), *regs)
                response_pdu = bytes([function, len(payload)]) + payload
            response_header = struct.pack(">HHHB", tid, 0, len(response_pdu)+1, unit)
            sock.sendall(response_header + response_pdu)
        except Exception:
            return


class Server(socketserver.ThreadingTCPServer):
    allow_reuse_address = True
    daemon_threads = True


def main():
    parser = argparse.ArgumentParser(description="Automatrix Modbus TCP test simulator")
    parser.add_argument("--host", default="0.0.0.0")
    parser.add_argument("--port", type=int, default=1502)
    args = parser.parse_args()
    with Server((args.host,args.port), Handler) as server:
        print("Modbus simulator listening on %s:%s (read functions 3/4)" % (args.host,args.port))
        print("Default pilot register map: input registers 0..5, Unit ID is echoed.")
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            print("Simulator stopped.")


if __name__ == "__main__":
    main()
