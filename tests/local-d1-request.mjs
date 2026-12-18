// Child process of tests/local-d1.mjs: POST the SQL on stdin to the test
// server's SQL endpoint (CT_D1_URL) and print its JSON answer. A refused
// statement prints the server's message to stderr and exits 1.
import { text } from 'node:stream/consumers';

const response = await fetch(process.env.CT_D1_URL, {
  method: 'POST',
  body: await text(process.stdin),
});
const body = await response.text();
if (response.ok) process.stdout.write(body);
else {
  console.error(body);
  process.exitCode = 1;
}
