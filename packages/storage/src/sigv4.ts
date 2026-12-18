const encoder = new TextEncoder();

function toHex(buffer: ArrayBuffer): string {
  return Array.from(new Uint8Array(buffer), (b) =>
    b.toString(16).padStart(2, "0")
  ).join("");
}

export async function sha256HexBytes(
  data: Uint8Array | ArrayBuffer
): Promise<string> {
  const view = data instanceof Uint8Array ? data : new Uint8Array(data);
  const digest = await crypto.subtle.digest(
    "SHA-256",
    view.buffer.slice(view.byteOffset, view.byteOffset + view.byteLength) as ArrayBuffer
  );
  return toHex(digest);
}

async function hmacSha256(
  key: Uint8Array | ArrayBuffer,
  message: string
): Promise<ArrayBuffer> {
  const rawKey =
    key instanceof Uint8Array
      ? (key.buffer.slice(key.byteOffset, key.byteOffset + key.byteLength) as ArrayBuffer)
      : key;
  const cryptoKey = await crypto.subtle.importKey(
    "raw",
    rawKey,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  return crypto.subtle.sign("HMAC", cryptoKey, encoder.encode(message));
}

async function deriveSigningKey(
  secretAccessKey: string,
  dateStamp: string,
  region: string,
  service = "s3"
): Promise<ArrayBuffer> {
  const kDate = await hmacSha256(
    encoder.encode(`AWS4${secretAccessKey}`),
    dateStamp
  );
  const kRegion = await hmacSha256(kDate, region);
  const kService = await hmacSha256(kRegion, service);
  return hmacSha256(kService, "aws4_request");
}

function formatAmzDate(date: Date): { amzDate: string; dateStamp: string } {
  const iso = date.toISOString().replace(/[:-]|\.\d{3}/g, "");
  return {
    amzDate: iso,
    dateStamp: iso.slice(0, 8),
  };
}

function encodeS3Path(bucket: string, key: string): string {
  const encodedKey = key
    .split("/")
    .map((s) => encodeURIComponent(s))
    .join("/");
  return `/${encodeURIComponent(bucket)}/${encodedKey}`;
}

export interface SigV4Credentials {
  endpoint: string;
  region: string;
  bucketName: string;
  accessKeyId: string;
  secretAccessKey: string;
}

export async function signS3Headers(
  creds: SigV4Credentials,
  input: {
    method: "GET" | "PUT" | "HEAD" | "DELETE";
    key: string;
    payloadHashHex: string;
    headers?: Record<string, string>;
    now?: Date;
  }
): Promise<{ url: string; headers: Record<string, string> }> {
  const host = creds.endpoint.replace(/^https?:\/\//i, "").replace(/\/+$/, "");
  const path = encodeS3Path(creds.bucketName, input.key);
  const { amzDate, dateStamp } = formatAmzDate(input.now ?? new Date());

  const mergedHeaders: Record<string, string> = {
    host,
    "x-amz-content-sha256": input.payloadHashHex,
    "x-amz-date": amzDate,
  };
  for (const [k, v] of Object.entries(input.headers ?? {})) {
    mergedHeaders[k.toLowerCase()] = v.trim();
  }

  const sortedKeys = Object.keys(mergedHeaders).sort();
  const canonicalHeaders = sortedKeys
    .map((k) => `${k}:${mergedHeaders[k]}\n`)
    .join("");
  const signedHeaders = sortedKeys.join(";");

  const canonicalRequest = [
    input.method,
    path,
    "",
    canonicalHeaders,
    signedHeaders,
    input.payloadHashHex,
  ].join("\n");

  const canonicalHash = await sha256HexBytes(encoder.encode(canonicalRequest));
  const scope = `${dateStamp}/${creds.region}/s3/aws4_request`;
  const stringToSign = [
    "AWS4-HMAC-SHA256",
    amzDate,
    scope,
    canonicalHash,
  ].join("\n");

  const signingKey = await deriveSigningKey(
    creds.secretAccessKey,
    dateStamp,
    creds.region
  );
  const signature = toHex(await hmacSha256(signingKey, stringToSign));

  const authorization = `AWS4-HMAC-SHA256 Credential=${creds.accessKeyId}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;

  const outHeaders: Record<string, string> = {};
  for (const [k, v] of Object.entries(mergedHeaders)) {
    if (k !== "host") outHeaders[k] = v;
  }
  outHeaders.authorization = authorization;

  return {
    url: `https://${host}${path}`,
    headers: outHeaders,
  };
}

export async function presignS3Url(
  creds: SigV4Credentials,
  input: {
    method: "GET" | "PUT";
    key: string;
    expiresInSeconds: number;
    contentType?: string;
    now?: Date;
  }
): Promise<string> {
  const host = creds.endpoint.replace(/^https?:\/\//i, "").replace(/\/+$/, "");
  const path = encodeS3Path(creds.bucketName, input.key);
  const { amzDate, dateStamp } = formatAmzDate(input.now ?? new Date());
  const expires = Math.max(1, Math.min(3600, Math.floor(input.expiresInSeconds)));
  const scope = `${dateStamp}/${creds.region}/s3/aws4_request`;

  const signedHeaderNames = input.contentType ? "content-type;host" : "host";
  const canonicalHeaders = input.contentType
    ? `content-type:${input.contentType.trim()}\nhost:${host}\n`
    : `host:${host}\n`;

  const queryParams: Array<[string, string]> = [
    ["X-Amz-Algorithm", "AWS4-HMAC-SHA256"],
    ["X-Amz-Credential", `${creds.accessKeyId}/${scope}`],
    ["X-Amz-Date", amzDate],
    ["X-Amz-Expires", String(expires)],
    ["X-Amz-SignedHeaders", signedHeaderNames],
  ];
  queryParams.sort(([a], [b]) => a.localeCompare(b));

  const canonicalQuery = queryParams
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
    .join("&");

  const canonicalRequest = [
    input.method,
    path,
    canonicalQuery,
    canonicalHeaders,
    signedHeaderNames,
    "UNSIGNED-PAYLOAD",
  ].join("\n");

  const canonicalHash = await sha256HexBytes(encoder.encode(canonicalRequest));
  const stringToSign = [
    "AWS4-HMAC-SHA256",
    amzDate,
    scope,
    canonicalHash,
  ].join("\n");

  const signingKey = await deriveSigningKey(
    creds.secretAccessKey,
    dateStamp,
    creds.region
  );
  const signature = toHex(await hmacSha256(signingKey, stringToSign));

  return `https://${host}${path}?${canonicalQuery}&X-Amz-Signature=${signature}`;
}
