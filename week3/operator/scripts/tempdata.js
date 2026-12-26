// Imported first by the checks so they never delete or write a live run's state.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

process.env.OPERATOR_DATA_DIR ||= fs.mkdtempSync(path.join(os.tmpdir(), "operator-check-"));
