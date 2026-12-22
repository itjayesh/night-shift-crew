You are working in the project folder C:\Users\Jayesh\night-shift. In test/github.integration.test.mjs, the last block writes
'three' into file.txt (a real change) and then expects commitAll to return false. That expectation is wrong. Delete the line
`fs.writeFileSync(path.join(work, 'file.txt'), 'three\n');` so the 'noop' commitAll runs on a clean tree and returns false.
Also in src/github.mjs commitAll, for rename/copy entries (status starting with 'R' or 'C') skip the NEXT entry (the old path)
instead of `break`. Change nothing else. Run `npm test`. Do not commit. Reply in one line.
