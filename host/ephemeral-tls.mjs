import {generateKeyPairSync, randomBytes, sign, X509Certificate} from 'node:crypto';
import {isIPv4} from 'node:net';

function derLen(n) {
  if (n < 0x80) return Buffer.from([n]);
  const bytes = [];
  for (let v = n; v > 0; v >>= 8) bytes.unshift(v & 0xff);
  return Buffer.from([0x80 | bytes.length, ...bytes]);
}
const tag = (t, body) => Buffer.concat([Buffer.from([t]), derLen(body.length), body]);
const seq = (...parts) => tag(0x30, Buffer.concat(parts));
const set = (...parts) => tag(0x31, Buffer.concat(parts));
const oid = (...nums) => {
  const out = [nums[0] * 40 + nums[1]];
  for (const n of nums.slice(2)) {
    const tmp = [n & 0x7f];
    for (let v = n >>> 7; v > 0; v >>>= 7) tmp.unshift((v & 0x7f) | 0x80);
    out.push(...tmp);
  }
  return tag(0x06, Buffer.from(out));
};
const int = buf => {
  let b = Buffer.isBuffer(buf) ? buf : Buffer.from([buf]);
  while (b.length > 1 && b[0] === 0 && (b[1] & 0x80) === 0) b = b.subarray(1);
  if (b[0] & 0x80) b = Buffer.concat([Buffer.from([0]), b]);
  return tag(0x02, b);
};
const bitString = buf => tag(0x03, Buffer.concat([Buffer.from([0]), buf]));
const oct = buf => tag(0x04, buf);
const utf8 = s => tag(0x0c, Buffer.from(s, 'utf8'));
const utcTime = date => {
  const p = n => String(n).padStart(2, '0');
  const s = p(date.getUTCFullYear() % 100) + p(date.getUTCMonth() + 1) + p(date.getUTCDate()) +
    p(date.getUTCHours()) + p(date.getUTCMinutes()) + p(date.getUTCSeconds()) + 'Z';
  return tag(0x17, Buffer.from(s, 'ascii'));
};

export function generateEphemeralTls(address, ttlMs = 86400000, now = Date.now()) {
  if (!isIPv4(address)) throw Error('临时 HTTPS 证书仅支持私有 IPv4 地址');
  const {privateKey, publicKey} = generateKeyPairSync('ec', {namedCurve: 'prime256v1'});
  const serial = randomBytes(16);
  serial[0] &= 0x7f;
  if (serial[0] === 0) serial[0] = 1;
  const sigAlg = seq(oid(1, 2, 840, 10045, 4, 3, 2)); // ecdsa-with-SHA256
  const name = seq(set(seq(oid(2, 5, 4, 3), utf8('Hivantoji Local'))));
  const notBefore = new Date(now - 60000);
  const clampedTtl = Math.min(Math.max(ttlMs || 86400000, 300000), 7 * 86400000);
  const notAfter = new Date(now + clampedTtl);
  const spki = publicKey.export({type: 'spki', format: 'der'});
  const ipBytes = Buffer.from(address.split('.').map(Number));
  const ext = (id, critical, value) => seq(id, ...(critical ? [Buffer.from([0x01, 0x01, 0xff])] : []), oct(value));
  const extensions = tag(0xa3, seq(
    ext(oid(2, 5, 29, 19), true, seq()), // BasicConstraints: CA=FALSE
    ext(oid(2, 5, 29, 15), true, tag(0x03, Buffer.from([7, 0x80]))), // KeyUsage: digitalSignature
    ext(oid(2, 5, 29, 37), false, seq(oid(1, 3, 6, 1, 5, 5, 7, 3, 1))), // ExtKeyUsage: serverAuth
    ext(oid(2, 5, 29, 17), false, seq(tag(0x87, ipBytes))) // SubjectAltName: iPAddress
  ));
  const tbs = seq(
    tag(0xa0, int(2)), // v3
    int(serial),
    sigAlg,
    name,
    seq(utcTime(notBefore), utcTime(notAfter)),
    name,
    spki,
    extensions
  );
  const signature = sign('sha256', tbs, privateKey);
  const der = seq(tbs, sigAlg, bitString(signature));
  const b64 = der.toString('base64').match(/.{1,64}/g).join('\n');
  const cert = Buffer.from(`-----BEGIN CERTIFICATE-----\n${b64}\n-----END CERTIFICATE-----\n`, 'ascii');
  const key = Buffer.from(privateKey.export({type: 'pkcs8', format: 'pem'}), 'ascii');
  const parsed = new X509Certificate(cert);
  if (!parsed.checkIP(address)) throw Error('临时证书 IP SAN 校验失败');
  return {host: address, cert, key, ephemeral: true};
}
