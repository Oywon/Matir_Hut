import { execFileSync } from 'node:child_process'
import { writeFileSync } from 'node:fs'
import openapiTS, { astToString } from 'openapi-typescript'

const schema = execFileSync(process.env.PYTHON || 'python', [
  '-c', 'import json; from app.main import app; print(json.dumps(app.openapi(), sort_keys=True))',
], { cwd: 'backend', encoding: 'utf8' })
const nodes = await openapiTS(JSON.parse(schema), { alphabetize: true })
writeFileSync('src/api.generated.ts', '// Generated with npm run api:generate\n' + astToString(nodes))
