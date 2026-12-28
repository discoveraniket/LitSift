import type { EuropePmcAuthor, ResolvedDoiMetadata } from './types';
import {
  EMAIL_REGEX,
  PMCID_REGEX,
  PMID_REGEX,
  isQueryWorthyTitle,
  normalizeDoi,
} from './identifiers';

export function parseEuropePmcItem(
  item: Record<string, unknown>,
  fallbackDoi: string,
): ResolvedDoiMetadata {
  const doi = item.doi ? normalizeDoi(String(item.doi)) : fallbackDoi;
  const rawTitle =
    (item.title as string)?.replace(/<[^>]+>/g, '') || 'Untitled Article';
  const authorString = (item.authorString as string) || '';
  const authors = authorString
    ? authorString.split(',').map((a) => a.trim())
    : [];

  let correspondingAuthor = authors[0] || '';
  let authorEmail = '';
  let authorInstitution = '';
  let authorOrcid = '';

  const authorList = (
    item.authorList as { author?: EuropePmcAuthor[] } | undefined
  )?.author;
  if (Array.isArray(authorList) && authorList.length > 0) {
    const targetAuthor =
      authorList.find((a) => a.corresponding === 'Y') || authorList[0];

    if (targetAuthor.fullName) {
      correspondingAuthor = targetAuthor.fullName;
    } else if (targetAuthor.firstName && targetAuthor.lastName) {
      correspondingAuthor = `${targetAuthor.firstName} ${targetAuthor.lastName}`;
    }

    if (targetAuthor.affiliation) {
      authorInstitution = targetAuthor.affiliation;
    } else if (
      targetAuthor.authorAffiliationDetailsList?.authorAffiliation?.[0]
        ?.affiliation
    ) {
      authorInstitution =
        targetAuthor.authorAffiliationDetailsList.authorAffiliation[0]
          .affiliation || '';
    }

    const emailMatch = authorInstitution.match(EMAIL_REGEX);
    if (emailMatch) {
      authorEmail = emailMatch[1];
    }

    if (
      targetAuthor.authorId?.type?.toLowerCase() === 'orcid' &&
      targetAuthor.authorId.value
    ) {
      authorOrcid = `https://orcid.org/${targetAuthor.authorId.value}`;
    }
  }

  const journalInfo = item.journalInfo as
    | { journal?: { title?: string } }
    | undefined;
  const pmcid = (item.pmcid as string) || undefined;
  const isOpenAccess = item.isOpenAccess === 'Y';

  return {
    doi,
    title: rawTitle,
    authors,
    correspondingAuthor: correspondingAuthor || authors[0],
    authorEmail: authorEmail || undefined,
    authorInstitution: authorInstitution || undefined,
    authorOrcid: authorOrcid || undefined,
    journal: (item.journalTitle as string) || journalInfo?.journal?.title,
    year: item.pubYear ? Number.parseInt(String(item.pubYear), 10) : undefined,
    license:
      (item.license as string) || (isOpenAccess ? 'Open Access' : undefined),
    pmcid,
    pmid: (item.pmid as string) || undefined,
    isOpenAccess,
    hasOnlineJson: Boolean(pmcid),
  };
}

export function buildEuropePmcQuery(params: {
  doi?: string;
  pmcid?: string;
  pmid?: string;
  title?: string;
}): {
  query: string;
  mode: 'doi' | 'pmcid' | 'pmid' | 'title';
} | null {
  if (params.doi?.includes('/')) {
    return { query: `doi:"${params.doi}"`, mode: 'doi' };
  }
  if (params.pmcid && PMCID_REGEX.test(params.pmcid)) {
    return { query: params.pmcid.toUpperCase(), mode: 'pmcid' };
  }
  if (params.pmid && PMID_REGEX.test(params.pmid)) {
    return { query: `ext_id:${params.pmid}`, mode: 'pmid' };
  }
  if (isQueryWorthyTitle(params.title)) {
    const cleanTitle = params.title?.replace(/"/g, '').trim();
    return { query: `TITLE:"${cleanTitle}"`, mode: 'title' };
  }
  return null;
}
