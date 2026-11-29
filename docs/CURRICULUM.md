# Curriculum data model and publication rules

## Source catalogue

The initial approved source catalogue contains the official portals listed in the MVP specification:

- CBSE Academic: https://cbseacademic.nic.in/
- CBSE: https://www.cbse.gov.in/
- NCERT: https://ncert.nic.in/

The domain helper accepts HTTPS URLs on these exact hostnames and their subdomains. A non-official host, deceptive hostname or plain HTTP is rejected by the current validator. This is a domain gate, not proof that an individual document has already been verified.

## Document metadata

`src/domain/curriculum.ts` models a curriculum document with a stable ID, title, source URL, document type, academic session, optional publication date and page count, retrieval timestamp, SHA-256 content hash and verification lifecycle status.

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

This gate does not fetch documents, establish the truth of extracted content, or replace human review. No CBSE/NCERT chapter records have been loaded yet.

## Version comparison

`src/domain/curriculum-version.ts` compares two chapter snapshots using stable chapter IDs. It returns separate lists for added, removed and modified records. A modification is currently detected when a chapter title, order, inclusion status or ordered topic-ID list changes. Source-page changes are kept separate as provenance updates rather than treated as a curriculum content change.

Duplicate IDs are rejected instead of allowing the later record to silently overwrite the earlier one. The comparison helper does not create any syllabus data; it compares only records supplied to it.
