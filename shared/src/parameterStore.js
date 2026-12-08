// Lectura de Parameter Store (solo en AWS, ADR-0010). El SDK v3 lo trae el runtime de Lambda y se
// carga al usarse, para que en local nunca se requiera ni se llame a AWS.
let client;

async function readParameter(name) {
  const { SSMClient, GetParameterCommand } = require('@aws-sdk/client-ssm');
  if (!client) {
    client = new SSMClient({});
  }
  const { Parameter } = await client.send(
    new GetParameterCommand({ Name: name, WithDecryption: true }),
  );
  return Parameter.Value;
}

module.exports = { readParameter };
