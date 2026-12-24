#!/bin/sh
set -eu
blood build deadeye --emit cdylib --target wasm32-unknown-unknown --release --opt 3 -o public/game.wasm
