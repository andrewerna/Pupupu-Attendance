// Keep the rendered canvas across projector polls. Only page changes trigger PDF rendering.
let source,
  loading,
  documentTask,
  pageNumber,
  canvas,
  generation = 0,
  failure;
export async function showPage(host, url, index, translate) {
  if (source !== url) {
    const pdfjs = await import("/pdf.mjs");
    pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.mjs";
    if (source !== url) {
      documentTask?.destroy();
      source = url;
      pageNumber = null;
      documentTask = pdfjs.getDocument({
        url,
        isEvalSupported: false,
        useSystemFonts: true,
        standardFontDataUrl: "/fonts/",
        cMapUrl: "/cmaps/",
        cMapPacked: true,
      });
      loading = documentTask.promise;
    }
  }
  if (index === pageNumber) {
    if (canvas) host.replaceChildren(canvas);
    else host.textContent = translate(failure || "Загрузка слайда…");
    return;
  }
  pageNumber = index;
  canvas = null;
  failure = null;
  const version = ++generation;
  host.textContent = translate("Загрузка слайда…");
  try {
    const doc = await loading,
      page = await doc.getPage(index + 1);
    const unit = page.getViewport({ scale: 1 });
    const viewport = page.getViewport({
      scale: Math.min(2400 / unit.width, 1800 / unit.height),
    });
    const next = document.createElement("canvas");
    next.width = viewport.width;
    next.height = viewport.height;
    await page.render({ canvasContext: next.getContext("2d"), viewport })
      .promise;
    if (version === generation) {
      canvas = next;
      document.querySelector(".pdf-page")?.replaceChildren(canvas);
    }
    page.cleanup();
  } catch {
    if (version === generation) {
      failure = "Не удалось отобразить страницу PDF";
      const current = document.querySelector(".pdf-page");
      if (current) current.textContent = translate(failure);
    }
  }
}
