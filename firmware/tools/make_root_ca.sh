#!/bin/sh
# Rebuilds src/root_ca.h from the system trust store (Debian/Ubuntu paths).
set -e
cd "$(dirname "$0")/../src"
{
  echo '// Root certificates the device trusts for HTTPS to Supabase (*.supabase.co).'
  echo '#pragma once'
  echo 'static const char kRootCaBundle[] PROGMEM = R"PEM('
  for c in GTS_Root_R1 GTS_Root_R4 ISRG_Root_X1 ISRG_Root_X2; do cat /etc/ssl/certs/$c.pem; done
  echo ')PEM";'
} > root_ca.h
echo "wrote $(pwd)/root_ca.h"
