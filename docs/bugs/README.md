# Bugs

One folder per diagnosed bug, named for the **symptom** (`viewer-blurry-at-zoom`), not the cause. A bug fix needs no todo: this folder is the record. Method: [guidelines/bug-triage.md](../guidelines/bug-triage.md).

Each folder holds two files that link to each other. Copy from [TEMPLATE-detail.md](TEMPLATE-detail.md) and [TEMPLATE-resolution.md](TEMPLATE-resolution.md). Add a row below in the same PR.

| Bug | Symptom | Cause | Fixed in |
|---|---|---|---|
| [https-namespaces-lose-content](https-namespaces-lose-content/README.md) | Items lose content and authors | Namespace addresses written with `https` | The first `feeds` release preparation |
| [websub-hub-confirmation-lost](websub-hub-confirmation-lost/README.md) | A hub's confirmation is lost | The README example saved a stale copy over the hub's check | [#26](https://github.com/permpress/pubmahub/pull/26) |
| [websub-delivery-loses-character-set](websub-delivery-loses-character-set/README.md) | A delivery in another character set is read wrongly | The README example dropped the delivery's content type | [#26](https://github.com/permpress/pubmahub/pull/26) |
