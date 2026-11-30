#!/usr/bin/env python3
"""Extract the first JSON value from a saved MCP result file (strips fence/notice lines). Usage: clean_mcp.py IN OUT"""
import json, sys
s = open(sys.argv[1]).read()
i = min([p for p in (s.find('{'), s.find('[')) if p >= 0])
obj, _ = json.JSONDecoder().raw_decode(s[i:])
json.dump(obj, open(sys.argv[2], 'w'))
