// LOCAL TESTS ONLY – stand-in for `upload` / `uploadPresigned` from @vercel/blob/client (browser side).
// Same call sequence as the real ones: ask handleUploadUrl for permission, then send the file.
async function requestToken(pathname, opts, type) {
  const r = await fetch(opts.handleUploadUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ type, payload: { pathname, callbackUrl: "", clientPayload: opts.clientPayload, multipart: !!opts.multipart } }),
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.error || "token request failed");
  return data.clientToken || data.token;
}

function send(pathname, file, opts, token) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", "/dev/blob-put?pathname=" + encodeURIComponent(pathname));
    xhr.setRequestHeader("x-token", token);
    xhr.upload.onprogress = (e) => opts.onUploadProgress?.({ loaded: e.loaded, total: e.total, percentage: (e.loaded / e.total) * 100 });
    xhr.onload = () => (xhr.status === 200 ? resolve(JSON.parse(xhr.responseText)) : reject(new Error(xhr.responseText)));
    xhr.onerror = () => reject(new Error("network error"));
    opts.abortSignal?.addEventListener("abort", () => {
      xhr.abort();
      const e = new Error("aborted");
      e.name = "AbortError";
      reject(e);
    });
    xhr.send(file);
  });
}

export async function upload(pathname, file, opts) {
  return send(pathname, file, opts, await requestToken(pathname, opts, "blob.generate-client-token"));
}

export async function uploadPresigned(pathname, file, opts) {
  return send(pathname, file, opts, await requestToken(pathname, opts, "blob.generate-presigned-url"));
}
