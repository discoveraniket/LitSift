import type React from 'react';
import { useCallback, useEffect, useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import { extractTocFromMarkdown, type TocItem } from '../utils/tocParser';
import { extractOutlineFromPdf } from '../utils/pdfOutlineParser';
import {
  getPaperFileBase,
  type ReaderViewFormat,
  type UnifiedPaperItem,
} from '../utils/paperReaderUtils';

export interface UsePaperTocOptions {
  unifiedItems: UnifiedPaperItem[];
  onRefreshFolder?: () => void;
}

export function usePaperToc({
  unifiedItems,
  onRefreshFolder,
}: UsePaperTocOptions) {
  const [expandedFile, setExpandedFile] = useState<string | null>(null);
  const [tocMap, setTocMap] = useState<Record<string, TocItem[]>>({});
  const [activeSectionId, setActiveSectionId] = useState<string | null>(null);
  const [paperActiveFormats, setPaperActiveFormats] = useState<
    Record<string, ReaderViewFormat>
  >({});

  // Listen to active section from reader scroll spy
  useEffect(() => {
    const handleActiveSection = (e: Event) => {
      const customEvent = e as CustomEvent<{ sectionId: string }>;
      if (customEvent.detail?.sectionId) {
        setActiveSectionId(customEvent.detail.sectionId);
      }
    };

    window.addEventListener('litsift-active-section', handleActiveSection);
    return () =>
      window.removeEventListener('litsift-active-section', handleActiveSection);
  }, []);

  // Listen to PDF outline broadcasts and active page changes
  useEffect(() => {
    const handlePdfOutline = (e: Event) => {
      const customEvent = e as CustomEvent<{
        fileName: string;
        items: TocItem[];
      }>;
      if (customEvent.detail?.items?.length) {
        const key = customEvent.detail.fileName;
        const fileBase = getPaperFileBase(key);
        setTocMap((prev) => ({
          ...prev,
          [key]: customEvent.detail.items,
          [fileBase]: customEvent.detail.items,
          [`${fileBase}:pdf`]: customEvent.detail.items,
        }));
      }
    };

    const handlePdfPage = (e: Event) => {
      const customEvent = e as CustomEvent<{
        pageNumber: number;
        fileName?: string;
      }>;
      if (customEvent.detail?.pageNumber) {
        const fileKey = expandedFile;
        const items = fileKey
          ? tocMap[`${fileKey}:pdf`] ||
            tocMap[fileKey] ||
            (customEvent.detail.fileName
              ? tocMap[getPaperFileBase(customEvent.detail.fileName)]
              : [])
          : [];
        if (items && items.length > 0) {
          let currentItem = items[0];
          for (const it of items) {
            if (
              it.pageNumber !== undefined &&
              it.pageNumber <= customEvent.detail.pageNumber
            ) {
              currentItem = it;
            } else if (
              it.pageNumber !== undefined &&
              it.pageNumber > customEvent.detail.pageNumber
            ) {
              break;
            }
          }
          if (currentItem) {
            setActiveSectionId(currentItem.id);
          }
        }
      }
    };

    window.addEventListener('litsift-pdf-outline-loaded', handlePdfOutline);
    window.addEventListener('litsift-pdf-page-changed', handlePdfPage);
    return () => {
      window.removeEventListener(
        'litsift-pdf-outline-loaded',
        handlePdfOutline,
      );
      window.removeEventListener('litsift-pdf-page-changed', handlePdfPage);
    };
  }, [expandedFile, tocMap]);

  const loadTocForPaper = useCallback(
    async (item: UnifiedPaperItem, targetFormat?: ReaderViewFormat) => {
      const format =
        targetFormat ||
        paperActiveFormats[item.fileBase] ||
        (item.hasMd ? 'reading' : 'pdf');
      const isPdf = format === 'pdf';
      const formatKey = `${item.fileBase}:${isPdf ? 'pdf' : 'md'}`;

      if (tocMap[formatKey]) return;

      if (isPdf) {
        if (
          item.hasPdf &&
          item.pdfFile?.handle &&
          item.pdfFile.handle.kind === 'file'
        ) {
          try {
            const fh = item.pdfFile.handle as FileSystemFileHandle;
            const fileObj = await fh.getFile();
            const buffer = await fileObj.arrayBuffer();
            const loadingTask = pdfjsLib.getDocument({ data: buffer });
            const doc = await loadingTask.promise;
            const items = await extractOutlineFromPdf(doc, true);
            setTocMap((prev) => ({
              ...prev,
              [formatKey]: items,
              [`${item.fileBase}:pdf`]: items,
              [item.fileBase]: items,
            }));
          } catch (err) {
            console.warn('Could not read PDF outline for paper:', err);
          }
        }
      } else if (
        item.hasMd &&
        item.mdFile?.handle &&
        item.mdFile.handle.kind === 'file'
      ) {
        try {
          const fh = item.mdFile.handle as FileSystemFileHandle;
          const fileObj = await fh.getFile();
          const text = await fileObj.text();
          const items = extractTocFromMarkdown(text);
          setTocMap((prev) => ({
            ...prev,
            [formatKey]: items,
            [`${item.fileBase}:md`]: items,
            [item.fileBase]: items,
          }));
        } catch (err) {
          console.warn('Could not read Markdown TOC for paper:', err);
        }
      }
    },
    [paperActiveFormats, tocMap],
  );

  // Sync format and refresh TOC when reader switches format
  useEffect(() => {
    const handlePaperFormatChanged = (e: Event) => {
      const customEvent = e as CustomEvent<{
        tabId?: string;
        fileBase: string;
        format: ReaderViewFormat;
      }>;
      if (customEvent.detail?.fileBase) {
        const { fileBase, format } = customEvent.detail;
        setPaperActiveFormats((prev) => ({
          ...prev,
          [fileBase]: format,
        }));

        const matchingItem = unifiedItems.find((p) => p.fileBase === fileBase);
        if (matchingItem && expandedFile === fileBase) {
          void loadTocForPaper(matchingItem, format);
        }
      }
    };

    window.addEventListener(
      'litsift-set-paper-format',
      handlePaperFormatChanged,
    );
    return () =>
      window.removeEventListener(
        'litsift-set-paper-format',
        handlePaperFormatChanged,
      );
  }, [unifiedItems, expandedFile, loadTocForPaper]);

  // Clean up TOC and collapse state if paper was deleted
  useEffect(() => {
    const handlePaperDeleted = (e: Event) => {
      const customEvent = e as CustomEvent<{ fileBase: string }>;
      const fileBase = customEvent.detail?.fileBase;
      if (fileBase) {
        setExpandedFile((prev) => (prev === fileBase ? null : prev));
        setTocMap((prev) => {
          const next = { ...prev };
          delete next[`${fileBase}:md`];
          delete next[`${fileBase}:pdf`];
          return next;
        });
      }
      onRefreshFolder?.();
    };
    window.addEventListener('litsift-paper-deleted', handlePaperDeleted);
    return () =>
      window.removeEventListener('litsift-paper-deleted', handlePaperDeleted);
  }, [onRefreshFolder]);

  const handleToggleExpandChevron = useCallback(
    async (e: React.MouseEvent, item: UnifiedPaperItem) => {
      e.stopPropagation();
      if (expandedFile === item.fileBase) {
        setExpandedFile(null);
      } else {
        setExpandedFile(item.fileBase);
        await loadTocForPaper(item);
      }
    },
    [expandedFile, loadTocForPaper],
  );

  const navigateToTocItem = useCallback((tocItem: TocItem) => {
    setActiveSectionId(tocItem.id);
    if (tocItem.pageNumber !== undefined) {
      window.dispatchEvent(
        new CustomEvent('litsift-pdf-jump-page', {
          detail: { pageNumber: tocItem.pageNumber },
        }),
      );
    } else {
      window.dispatchEvent(
        new CustomEvent('litsift-scroll-to-section', {
          detail: { sectionId: tocItem.id },
        }),
      );
    }
  }, []);

  return {
    expandedFile,
    setExpandedFile,
    tocMap,
    activeSectionId,
    setPaperActiveFormats,
    loadTocForPaper,
    handleToggleExpandChevron,
    navigateToTocItem,
  };
}
