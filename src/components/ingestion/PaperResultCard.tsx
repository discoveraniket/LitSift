import type React from 'react';
import {
  ChevronDown,
  ChevronRight,
  Download,
  Check,
  FileText,
  Loader2,
  ExternalLink,
  BookOpen,
} from 'lucide-react';
import type { SearchResultPaper } from '../../services/openAccessService';
import {
  parseAbstractSections,
  cleanPaperText,
} from '../../utils/abstractParser';

interface PaperResultCardProps {
  paper: SearchResultPaper;
  isExpanded: boolean;
  onToggleExpand: () => void;
  isImporting: boolean;
  isImported: boolean;
  onImport: (paper: SearchResultPaper) => void;
  hasWorkspace: boolean;
  isSelected?: boolean;
  onToggleSelect?: () => void;
}

export const PaperResultCard: React.FC<PaperResultCardProps> = ({
  paper,
  isExpanded,
  onToggleExpand,
  isImporting,
  isImported,
  onImport,
  hasWorkspace,
  isSelected,
  onToggleSelect,
}) => {
  const sections = parseAbstractSections(paper.abstract);
  const displayTitle = cleanPaperText(paper.title);

  return (
    <div className="flex flex-col text-xs transition-colors border-b border-[var(--vs-border-subtle)] last:border-b-0">
      {/* Compact Main Row */}
      <div className="p-3.5 flex items-start justify-between hover:bg-[var(--vs-bg-surface)] transition-colors gap-3">
        {/* Selection Checkbox */}
        {onToggleSelect && (
          <div className="mt-1 flex items-center justify-center flex-shrink-0">
            <input
              type="checkbox"
              checked={isSelected || false}
              onChange={onToggleSelect}
              disabled={isImported}
              title={
                isImported
                  ? 'Already in library'
                  : isSelected
                    ? 'Deselect paper'
                    : 'Select paper'
              }
              className="w-4 h-4 rounded border-[var(--vs-border-separator)] bg-[var(--vs-bg-menu)] text-[var(--vs-accent)] focus:ring-1 focus:ring-[var(--vs-accent)] focus:ring-offset-0 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
            />
          </div>
        )}

        {/* Expand / Collapse Button */}
        <button
          type="button"
          onClick={onToggleExpand}
          title={isExpanded ? 'Hide Details' : 'Show Details'}
          className="mt-0.5 p-1 text-[var(--vs-fg-muted)] hover:text-[var(--vs-fg-active)] hover:bg-[var(--vs-bg-surface)] rounded transition-colors flex-shrink-0 cursor-pointer"
        >
          {isExpanded ? (
            <ChevronDown className="w-4 h-4 text-[var(--vs-fg-info)]" />
          ) : (
            <ChevronRight className="w-4 h-4" />
          )}
        </button>

        {/* Paper Title & Compact Metadata Line */}
        <div className="flex-1 min-w-0 pr-2">
          <button
            type="button"
            onClick={onToggleExpand}
            className="font-semibold text-[var(--vs-fg-active)]/95 text-[13px] leading-snug cursor-pointer hover:text-[var(--vs-fg-info)] transition-colors line-clamp-2 text-left"
          >
            {displayTitle}
          </button>

          <div className="flex flex-wrap items-center gap-1.5 mt-1.5 text-[11px] text-[var(--vs-fg-muted)]">
            {paper.year && (
              <span className="px-1.5 py-0.5 rounded bg-[var(--vs-bg-tabbar)] text-[var(--vs-fg-muted)] font-mono text-[10px] font-medium border border-[var(--vs-border-subtle)]/60">
                {paper.year}
              </span>
            )}
            {paper.authors.length > 0 && (
              <span className="text-[var(--vs-fg-muted)]">
                {paper.authors[0]}
                {paper.authors.length > 1 ? ' et al.' : ''}
              </span>
            )}
            {paper.journal && (
              <>
                <span className="text-[var(--vs-fg-muted)]">•</span>
                <span className="italic truncate max-w-[280px] text-[var(--vs-fg-muted)]">
                  {paper.journal}
                </span>
              </>
            )}
            {paper.isOpenAccess && (
              <span className="ml-1 px-1.5 py-0.2 rounded bg-[var(--vs-fg-info)]/20 text-[var(--vs-fg-info)] border border-[var(--vs-fg-info)]/40 font-mono text-[10px] font-semibold">
                OA
              </span>
            )}
          </div>
        </div>

        {/* Action Button */}
        <div className="flex-shrink-0 mt-0.5">
          {isImported ? (
            <span className="inline-flex items-center space-x-1.5 px-3 py-1.5 text-emerald-400 bg-emerald-950/40 border border-emerald-800/50 rounded-md text-[11px] font-medium">
              <Check className="w-3.5 h-3.5" />
              <span>In Library</span>
            </span>
          ) : (
            <button
              type="button"
              onClick={() => onImport(paper)}
              disabled={isImporting || !hasWorkspace}
              title={
                hasWorkspace
                  ? 'Import Paper to Workspace'
                  : 'Open a workspace first'
              }
              className="px-3 py-1.5 bg-[var(--vs-bg-tabbar)] hover:bg-[var(--vs-bg-surface)] hover:text-[var(--vs-fg-active)] border border-[var(--vs-border-subtle)] hover:border-[var(--vs-border-subtle)] text-[var(--vs-fg-primary)] rounded-md text-[11px] font-medium transition-all flex items-center space-x-1.5 cursor-pointer disabled:opacity-40"
            >
              {isImporting ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--vs-fg-info)]" />
              ) : (
                <Download className="w-3.5 h-3.5 text-[var(--vs-fg-muted)]" />
              )}
              <span>Import</span>
            </button>
          )}
        </div>
      </div>

      {/* Collapsible Details Drawer */}
      {isExpanded && (
        <div className="px-4 pb-4 pt-1 bg-[var(--vs-bg-surface)]">
          <div className="bg-[var(--vs-bg-surface)] border border-[var(--vs-border-subtle)] rounded-lg p-4 space-y-3 shadow-inner">
            {/* Abstract Section Header */}
            <div className="flex items-center space-x-1.5 text-[10px] font-semibold tracking-wider uppercase text-[var(--vs-fg-muted)]">
              <FileText className="w-3.5 h-3.5 text-[var(--vs-fg-info)]" />
              <span>Abstract</span>
            </div>

            {/* Structured or Clean Abstract Body */}
            {sections.length > 0 ? (
              <div className="space-y-2.5">
                {sections.map((sec) => (
                  <div
                    key={`${sec.title || 'section'}-${sec.body.slice(0, 32)}`}
                    className="space-y-0.5"
                  >
                    {sec.title && (
                      <span className="inline-block px-1.5 py-0.5 rounded bg-[var(--vs-bg-tabbar)] text-[var(--vs-fg-info)] text-[10px] font-semibold uppercase tracking-wider mr-2 border border-[var(--vs-border-subtle)]">
                        {sec.title}
                      </span>
                    )}
                    <span className="text-[12px] leading-relaxed text-[var(--vs-fg-primary)]">
                      {sec.body}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <div className="text-[11px] text-[var(--vs-fg-muted)] italic">
                No abstract available for this article.
              </div>
            )}

            {/* Full Author List */}
            {paper.authors.length > 1 && (
              <div className="pt-2 border-t border-[var(--vs-border-subtle)] text-[11px] text-[var(--vs-fg-muted)] leading-snug">
                <span className="text-[var(--vs-fg-muted)] font-semibold text-[10px] uppercase tracking-wider block mb-1">
                  Authors
                </span>
                <span className="text-[var(--vs-fg-primary)]">
                  {paper.authors.join(', ')}
                </span>
              </div>
            )}

            {/* Interactive Metadata Badges / Pills */}
            <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[var(--vs-border-subtle)]">
              {paper.doi && (
                <a
                  href={`https://doi.org/${paper.doi}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center space-x-1.5 px-2.5 py-1 rounded bg-[var(--vs-bg-tabbar)] hover:bg-[var(--vs-bg-surface)] border border-[var(--vs-border-subtle)] text-[var(--vs-fg-info)] hover:text-[var(--vs-fg-info)] text-[11px] font-mono transition-colors group"
                  title="Open DOI"
                >
                  <span className="text-[var(--vs-fg-muted)] font-sans font-medium text-[10px] uppercase">
                    DOI
                  </span>
                  <span>{paper.doi}</span>
                  <ExternalLink className="w-2.5 h-2.5 opacity-60 group-hover:opacity-100" />
                </a>
              )}

              {paper.pmcid && (
                <a
                  href={`https://europepmc.org/article/PMC/${paper.pmcid.replace(/^PMC/i, '')}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center space-x-1.5 px-2.5 py-1 rounded bg-[var(--vs-bg-tabbar)] hover:bg-[var(--vs-bg-surface)] border border-[var(--vs-border-subtle)] text-[var(--vs-fg-success)] hover:text-[var(--vs-fg-success)] text-[11px] font-mono transition-colors group"
                  title="View on Europe PMC / PubMed Central"
                >
                  <span className="text-[var(--vs-fg-muted)] font-sans font-medium text-[10px] uppercase">
                    PMC
                  </span>
                  <span>{paper.pmcid}</span>
                  <ExternalLink className="w-2.5 h-2.5 opacity-60 group-hover:opacity-100" />
                </a>
              )}

              {paper.pmid && (
                <a
                  href={`https://pubmed.ncbi.nlm.nih.gov/${paper.pmid}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center space-x-1.5 px-2.5 py-1 rounded bg-[var(--vs-bg-tabbar)] hover:bg-[var(--vs-bg-surface)] border border-[var(--vs-border-subtle)] text-[var(--vs-fg-warning)] hover:text-[var(--vs-fg-warning)] text-[11px] font-mono transition-colors group"
                  title="View on PubMed"
                >
                  <span className="text-[var(--vs-fg-muted)] font-sans font-medium text-[10px] uppercase">
                    PMID
                  </span>
                  <span>{paper.pmid}</span>
                  <ExternalLink className="w-2.5 h-2.5 opacity-60 group-hover:opacity-100" />
                </a>
              )}

              {paper.hasFullTextXml && (
                <span className="inline-flex items-center space-x-1 px-2.5 py-1 rounded bg-[var(--vs-fg-success)]/20 border border-[var(--vs-fg-success)]/40 text-[var(--vs-fg-success)] text-[11px] font-medium">
                  <Check className="w-3 h-3" />
                  <span>JATS XML Available</span>
                </span>
              )}

              {paper.isOpenAccess && (
                <span className="inline-flex items-center space-x-1 px-2 py-0.5 rounded bg-[var(--vs-fg-info)]/20 border border-[var(--vs-fg-info)]/40 text-[var(--vs-fg-info)] text-[10px] font-semibold tracking-wide">
                  <BookOpen className="w-3 h-3" />
                  <span>OPEN ACCESS</span>
                </span>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default PaperResultCard;
