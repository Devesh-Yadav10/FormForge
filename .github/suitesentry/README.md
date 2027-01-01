# Engine test inventory

The coverage job compares Vitest's engine report with the reviewed snapshot
from d581a67 (26 tests). API tests run separately. Missing or newly skipped
tests appear in the job summary. They do not override test or coverage failures.
Invalid reports still fail the comparison.

When adding or intentionally renaming tests, run these commands from the
repository root in a clean, trusted checkout with SuiteSentry 0.1.0 installed.

```bash
npm ci
reports=$(mktemp -d)
npm run coverage -- --reporter=default --reporter=junit --outputFile.junit="$reports/engine.xml"
suitesentry .github/suitesentry/engine.xml "$reports/engine.xml" --report-only
```

Review each loss before updating. A rename appears as a removal and an addition.
Run the following only after confirming the run was complete and the changes
were intentional. Review the XML diff in the same PR.

```bash
suitesentry-baseline "$reports/engine.xml" "$reports/new.xml"
python3 -c 'import sys, xml.etree.ElementTree as ET; t = ET.parse(sys.argv[1]); ET.indent(t); t.write(".github/suitesentry/engine.xml", encoding="utf-8", xml_declaration=True)' "$reports/new.xml"
```
