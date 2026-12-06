// Preloaded only AFTER dependency installation. No project code or live services touched.
import {appendFileSync} from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import {syncBuiltinESMExports} from 'node:module';

function deny(kind) {
  // Deliberately omit the URL/arguments: never log a token-bearing URL.
  const line = `Node: forbidden outbound network operation (${kind})\n`;
  if (process.env.NETWORK_GUARD_LOG) appendFileSync(process.env.NETWORK_GUARD_LOG,line,'utf8');
  throw new Error(line.trim());
}
if (!globalThis.__RU_BASELINE_NETWORK_GUARD__) {
  globalThis.__RU_BASELINE_NETWORK_GUARD__ = true;
  globalThis.fetch = async () => deny('fetch');
  http.request = () => deny('http.request');
  http.get = () => deny('http.get');
  https.request = () => deny('https.request');
  https.get = () => deny('https.get');
  net.Socket.prototype.connect = function() { return deny('socket.connect'); };
  syncBuiltinESMExports();
}
