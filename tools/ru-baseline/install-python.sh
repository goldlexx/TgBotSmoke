#!/usr/bin/env bash
set -euo pipefail
python -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
site=$(.venv/bin/python -c 'import site; print(site.getsitepackages()[0])')
cp tools/ru-baseline/ru_baseline_network_guard.py "$site/ru_baseline_network_guard.py"
printf '%s\n' 'import ru_baseline_network_guard' > "$site/ru-baseline-network-guard.pth"
.venv/bin/python -c 'import sys; assert sys.modules["ru_baseline_network_guard"].NETWORK_GUARD_ACTIVE' 
.venv/bin/python --version
.venv/bin/python -m pip freeze
