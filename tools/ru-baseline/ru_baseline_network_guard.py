"""Offline guard copied into the temporary venv after pip install.

Allow local AF_UNIX IPC (asyncio's socketpair); forbid IPv4/IPv6 connections and
DNS during tests. A caught error still creates a marker checked by the workflow.
"""
import os
import socket

NETWORK_GUARD_ACTIVE = True
_original_connect = socket.socket.connect
_original_connect_ex = socket.socket.connect_ex
_original_sendto = socket.socket.sendto
_original_sendmsg = getattr(socket.socket, 'sendmsg', None)


def _deny(kind):
    marker = os.environ.get('NETWORK_GUARD_LOG')
    if marker:
        with open(marker, 'a', encoding='utf-8') as f:
            f.write(f'Python: forbidden outbound network operation ({kind})\n')
    raise RuntimeError(f'Offline baseline: {kind} forbidden')


def _internet(sock):
    return sock.family in (socket.AF_INET, socket.AF_INET6)


def _connect(self, address):
    if _internet(self):
        _deny('socket.connect')
    return _original_connect(self, address)


def _connect_ex(self, address):
    if _internet(self):
        _deny('socket.connect_ex')
    return _original_connect_ex(self, address)


def _sendto(self, *args):
    if _internet(self):
        _deny('socket.sendto')
    return _original_sendto(self, *args)


def _sendmsg(self, *args, **kwargs):
    if _internet(self):
        _deny('socket.sendmsg')
    return _original_sendmsg(self, *args, **kwargs)


def _dns(*args, **kwargs):
    _deny('DNS lookup')


socket.socket.connect = _connect
socket.socket.connect_ex = _connect_ex
socket.socket.sendto = _sendto
if _original_sendmsg is not None:
    socket.socket.sendmsg = _sendmsg
socket.getaddrinfo = _dns
socket.gethostbyname = _dns
socket.gethostbyname_ex = _dns
socket.gethostbyaddr = _dns
