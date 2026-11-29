# Curriculum data model and publication rules

## Source catalogue

The initial approved source catalogue contains the official portals listed in the MVP specification:

- CBSE Academic: https://cbseacademic.nic.in/
- CBSE: https://www.cbse.gov.in/
- NCERT: https://ncert.nic.in/

The domain helper accepts HTTPS URLs on these exact hostnames and their subdomains. A non-official host, a deceptive hostname or plain HTTP is rejected by the current validator. This is a domain gate, not a claim that an individual document has already been verified.

## Document metadata

`src/domain/curriculum.ts` models a curriculum document with:

- Stable document ID and title.
- Source URL and document type.
- Academic session.
- Optional publication date and verified page count.
- Retrieval timestamp.
- SHA-256 content hash.
- Verification lifecycle status.

## Chapter provenance

A chapter record carries a source document ID, page number and optional section reference. It also has an inclusion state and an approval lifecycle state.

## Publication gate

`validateChapterPublication` permits publication only when:

1. The chapter references the supplied source document.
2. The document has an approved or already-published verification state.
3. The chapter has an approved or already-published chapter state.
4. Inclusion is not marked unverified.
5. The source URL passes the official HTTPS domain check.
6. The document has a page count and the cited page is within that count.

This gate does not fetch documents, establish the truth of extracted content, or replace human review. No CBSE/NCERT chapter records have been loaded yet. The next phase is a bounded document-ingestion pipeline and an administrator review queue.
