#!/usr/bin/env sh
# Regenera los certificados de PRUEBA de DEPLOY-01, sección I (decisión 21). Solo para las pruebas:
# ninguna de estas claves se usa fuera de `tests/`.
#
#   ca-a.pem / ca-a.key.pem              CA de prueba A (la "configurada" con DB_SSL_CA_PATH)
#   ca-b.pem / ca-b.key.pem              CA de prueba B (una CA "ajena")
#   servidor-a.pem / servidor-a.key.pem  certificado del servidor firmado por la CA A
#   servidor-b.pem / servidor-b.key.pem  certificado del servidor firmado por la CA B
#
# Los dos certificados de servidor valen para 127.0.0.1 y localhost. Uso (Git Bash; MSYS_NO_PATHCONV
# evita que Git Bash convierta el `-subj` en una ruta):
#   MSYS_NO_PATHCONV=1 sh tests/fixtures/deploy01/tls/regenerar.sh
set -eu
cd "$(dirname "$0")"
DIAS=7300

ext_ca=ext-ca.tmp
ext_servidor=ext-servidor.tmp
trap 'rm -f "$ext_ca" "$ext_servidor" ./*.csr ./*.srl' EXIT

cat > "$ext_ca" <<'EOF'
basicConstraints = critical, CA:TRUE
keyUsage = critical, keyCertSign, cRLSign
subjectKeyIdentifier = hash
EOF

cat > "$ext_servidor" <<'EOF'
basicConstraints = critical, CA:FALSE
keyUsage = critical, digitalSignature, keyEncipherment
extendedKeyUsage = serverAuth
subjectAltName = IP:127.0.0.1, DNS:localhost
authorityKeyIdentifier = keyid
EOF

for ca in a b; do
  NOMBRE=$(echo "$ca" | tr 'ab' 'AB')
  openssl req -new -newkey rsa:2048 -nodes -keyout "ca-$ca.key.pem" -out "ca-$ca.csr" \
    -subj "/O=Comparador Pruebas/CN=CA de prueba $NOMBRE (TESTER)"
  openssl x509 -req -in "ca-$ca.csr" -signkey "ca-$ca.key.pem" -days "$DIAS" \
    -extfile "$ext_ca" -out "ca-$ca.pem"

  openssl req -new -newkey rsa:2048 -nodes -keyout "servidor-$ca.key.pem" -out "servidor-$ca.csr" \
    -subj "/O=Comparador Pruebas/CN=localhost"
  openssl x509 -req -in "servidor-$ca.csr" -CA "ca-$ca.pem" -CAkey "ca-$ca.key.pem" \
    -CAcreateserial -days "$DIAS" -extfile "$ext_servidor" -out "servidor-$ca.pem"
done
