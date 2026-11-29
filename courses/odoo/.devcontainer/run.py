# Runs one of the image's Odoo series: `run.py 18.0 <odoo arguments>`. Started with `-E -S`, so that only that
# series' Python packages are on the path: each series has its own `odoo`, and mixing two would break both.
import os
import site  # noqa: F401 - Odoo 19 and 20 hook their start-up on this module; with -S, importing it adds no path
import sys

series = sys.argv.pop(1)
sys.path.append(os.path.join(os.path.dirname(os.path.abspath(__file__)), series))
sys.argv[0] = "odoo"

import odoo.cli  # noqa: E402

odoo.cli.main()
