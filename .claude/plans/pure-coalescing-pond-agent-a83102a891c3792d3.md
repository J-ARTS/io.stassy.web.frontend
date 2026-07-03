# Database Architecture Research: Hybrid Search + Multi-Tenant + Relational Integrity

## Your Workload Profile Summary
- 30k tenants, 1k-100k records each (up to 1M)
- 30+ relational columns + JSON metadata + 128-dim vectors + sparse BM25
- 6-layer retrieval: exact -> adaptive -> BM25 -> semantic -> cross-lingual -> conflict detection
- Complex aggregations (GROUP BY + HAVING), JSON path queries, dedup/merge with audit
- Current: PostgreSQL + Qdrant (separate systems with sync)

---

## 1. E-Commerce Product Catalogs at Scale

### Shopify
- **Database**: PostgreSQL with shared-schema multi-tenancy (tenant_id on every table)
- **Search**: Separate Elasticsearch/OpenSearch indices for product search (facets, synonyms, merchandising rules)
- **Caching**: Redis for hot data and locks
- **Multi-tenancy**: Shared tables with tenant_id column. Even the smallest store benefits from platform-wide resource pooling
- **Key lesson**: They keep relational data in Postgres and search in a separate engine. Two systems, not one.

### Algolia (NeuralSearch)
- **Architecture**: Purpose-built search engine combining keyword + vector in a single query
- **Hybrid approach**: Unified infrastructure where queries express semantic weight (e.g., 0.7 semantic, 0.3 keyword) with structured filters
- **Speed trick**: "Neural hashing" compresses vectors to 1/10th size -- no GPU needed for serving
- **Relevance**: Named a Leader in 2025 Gartner Magic Quadrant for Search and Product Discovery
- **Key lesson**: Their hybrid search is a single engine, not two systems fused. But it's proprietary SaaS -- you can't self-host or customize the ranking pipeline.

### Relevance to Your Workload
Your 6-layer retrieval is more complex than typical e-commerce. Algolia's single-engine approach is appealing but lacks relational integrity. Shopify's Postgres+ES split is closest to your current Postgres+Qdrant architecture.

---

## 2. Enterprise Search / Knowledge Management

### Notion
- **Database**: PostgreSQL on AWS RDS, sharded by workspace_id
- **Scale**: 200+ billion block rows, hundreds of TB compressed
- **Sharding history**: 2021: 32 physical instances (15 logical shards each). 2023: 96 physical instances (5 logical shards each)
- **Data model**: Everything is a "block" -- text, images, database rows, pages all share the same schema
- **Partition key**: workspace_id -- all blocks for one workspace are co-located
- **CDC pipeline**: Postgres -> Debezium -> Kafka -> Apache Hudi -> S3 (data lake)
- **Key lesson**: Notion proved Postgres can scale to hundreds of billions of rows with workspace-based sharding. Their block model is similar to your "records" concept.

### Glean (Enterprise AI Search)
- **Architecture**: Hybrid retrieval combining traditional IR signals + synonym handling + query understanding + vector search + document understanding
- **Storage**: Vector embeddings + knowledge graph in search index + Amazon RDS
- **Fusion**: Reciprocal Rank Fusion (RRF) to merge keyword and semantic results
- **Personalization**: User role, team, interaction history, org structure all factor into ranking
- **Embedding training**: Fine-tuned per-customer on Amazon SageMaker via Apache Flink pipeline
- **Key lesson**: Multiple retrieval layers (like your 6 layers) fused with RRF. They use RDS for relational data + a separate search index. Not one unified system.

### Confluence
- **Search**: Apache Lucene-based (the core of both Solr and Elasticsearch)
- **Query language**: CQL (Confluence Query Language), compatible with Lucene/OpenSearch
- **Key lesson**: Even Atlassian uses a dedicated search engine separate from their relational store.

### Relevance to Your Workload
Notion's workspace-sharded Postgres is directly applicable. Glean's multi-layer retrieval with RRF fusion is architecturally similar to your 6-layer system. The pattern is consistent: relational DB + separate search/vector engine.

---

## 3. CRM Dedup/Merge at Scale

### Salesforce
- **Database**: Oracle, single shared relational database per "pod" (instance)
- **Multi-tenancy**: Metadata-driven -- custom objects/fields are stored as metadata, not actual DB columns. Every record has an OrgID.
- **Scale**: 8,000+ orgs per instance, dozens of pods globally
- **Query optimization**: Custom optimizer that accounts for per-tenant data volumes (standard cost-based optimizers fail in multi-tenant)
- **Dedup**: Built-in matching rules + third-party tools (Insycle, Dedupely) for complex scenarios
- **Key lesson**: At extreme multi-tenant scale, you need a custom query planner. Standard Postgres optimizer may struggle when tenant data sizes vary 100x (1k vs 100k records).

### HubSpot
- **Dedup approach**: Three modes -- automated (background), on-demand (manual), preventative (pre-insert)
- **Master record selection**: Critical architectural decision -- which record "wins" during merge
- **Cross-system sync**: "Tagging" master records across HubSpot+Salesforce to maintain sync integrity
- **Key lesson**: Dedup at scale requires a formal "master record selection" algorithm, not ad-hoc logic. Your merge operations need the same.

### Relevance to Your Workload
Your conflict detection and merge operations are CRM-like problems. Salesforce's metadata-driven approach is interesting but probably overkill. The master record selection pattern from CRM dedup is directly applicable to your record merge logic.

---

## 4. Content Recommendation Systems

### Spotify
- **Search**: Elasticsearch for traditional retrieval
- **Semantic**: Dense Retrieval (ML model producing query + episode vectors in shared embedding space)
- **Hybrid approach**: Multiple retrieval sources feeding into a final-stage reranking model
- **Architecture**: NL search is an "additional source" alongside the ES cluster, not a replacement
- **Key lesson**: Multi-source retrieval with late-stage reranking. Similar to your layered approach.

### Netflix
- **Architecture**: Ensemble of specialized models, unified via "Hydra" multi-task learning
- **Vector search**: 384-dimensional embeddings for content similarity
- **Infrastructure**: Real-time feature engineering pipelines computing user preference vectors, content similarity matrices, contextual embeddings
- **Key lesson**: At Netflix scale, they consolidate specialized models into unified architectures. Your 6 layers could eventually become a single multi-task scoring model.

### Pinterest
- **Retrieval**: Large-scale learned retrieval with two-tower models (query tower + item tower)
- **Infrastructure**: Custom ANN serving system ("Manas"), RocksDB for real-time data, Spark for batch
- **Modern**: PinRec uses GPT-2 for generative retrieval, Faiss for ANN
- **Lambda architecture**: Batch (daily Spark) + real-time (RocksDB key-value store)
- **Key lesson**: At billion-scale, custom ANN serving is necessary. At your scale (30k tenants x 100k records = ~3B total), off-the-shelf solutions should suffice.

### Relevance to Your Workload
Your multi-layer retrieval mirrors Spotify's multi-source approach. The late-stage reranking pattern is battle-tested across all major recommendation companies. Your scale (~3B total records at max) is within reach of off-the-shelf solutions.

---

## 5. Multi-Tenant SaaS with Complex Queries

### Figma
- **Database**: PostgreSQL (single instance in 2020 -> distributed architecture by 2022, ~100x growth)
- **Scaling strategy**: Vertical partitioning first (split related table groups), then horizontal sharding
- **Sharding approach**: "Logical sharding" at app layer separate from "physical sharding" at Postgres layer. Logical shards are views per table, making data appear sharded while physically on one host.
- **Replication**: Logical replication (not physical) for flexibility -- port subset of tables, different PG versions
- **Why not NoSQL**: "Very complex relational data model" -- NoSQL APIs don't offer the versatility
- **Key lesson**: Figma's approach is instructive -- they stayed on Postgres despite 100x growth because their relational model was too complex to port. Your 30+ column records with JOINs and aggregations face the same constraint.

### Citus (Postgres Extension for Multi-Tenant)
- **Approach**: Turns Postgres into a distributed, horizontally-scalable database
- **Multi-tenant sharding**: Row-based sharding on tenant_id, all data for one tenant co-located
- **Key advantages**: Cross-tenant queries are trivial, dense tenant packing, standard Postgres API
- **Key lesson**: Citus is purpose-built for your exact pattern -- multi-tenant sharding with complex relational queries. It's the most natural extension of your current Postgres setup.

### PostgreSQL Multi-Tenancy Patterns (General)
- **Shared schema**: tenant_id column + Row-Level Security. Simple, cost-effective, poor isolation.
- **Schema-per-tenant**: Each tenant gets own schema. Good for 1-10k tenants.
- **Database-per-tenant**: Maximum isolation, maximum cost. Impractical at 30k tenants.
- **Recommended for 30k tenants**: Shared schema with Citus sharding on workspace_id.

---

## 6. Elasticsearch vs Qdrant for Hybrid Search

### Elasticsearch
- **Hybrid search**: Built-in since v8.9 via RRF (Reciprocal Rank Fusion) and linear combination
- **ES|QL (v9.2)**: New query language with FORK/FUSE commands for multi-branch hybrid execution
- **Strengths**: Battle-tested, rich aggregations, synonym handling, multi-lingual stemming, typo tolerance, observability
- **Monitoring**: Detailed query performance, index health, scoring distribution, user behavior analytics
- **Scale**: Proven at thousands of tenants with complex queries

### Qdrant
- **Strengths**: Best open-source vector search performance with filtering
- **Weaknesses**: No native BM25 (vector-only by default). Horizontal scaling still evolving. Complex multi-filter queries on high-cardinality fields can degrade.
- **Multi-tenancy**: Payload-based filtering, not true tenant isolation

### Verdict for Your Workload
**Elasticsearch is a better fit than Qdrant for your multi-layer retrieval**. Reasons:
1. Native BM25 + vector hybrid in one system (Qdrant lacks BM25)
2. Complex aggregations (GROUP BY equivalents) that Qdrant doesn't support
3. Synonym handling, multi-lingual stemming built-in (critical for your cross-lingual layer)
4. Mature observability and monitoring
5. Proven at multi-tenant scale with filtering

**However**: ES adds operational complexity vs. Qdrant. And you'd still need Postgres for relational integrity, ACID transactions, JOINs, and audit trail.

---

## 7. Vespa and Weaviate

### Vespa
- **Architecture**: Shared-nothing, compute-local execution. All ranking, filtering, model execution happen where data lives.
- **Hybrid search**: BM25 + vector + structured filters in a single query, single engine
- **Performance**: 8.5x higher throughput per CPU than Elasticsearch for hybrid queries. 12.9x for vector. 6.5x for lexical. 4x for updates. (Jan 2025 benchmark)
- **Multi-stage ranking**: Custom multi-pass ranking with ML model integration. Query-time features: BM25, proximity, freshness, personalization vectors, on-the-fly tensors.
- **Structured filtering**: Database-type indexes on structured fields alongside text/vector indexes
- **Key advantage**: Your 6-layer retrieval could be expressed as a single multi-stage rank profile in Vespa

### Weaviate
- **Multi-tenancy**: Per-tenant sharded architecture -- each tenant gets a dedicated shard within a collection
- **Scale**: Designed for millions of tenants with full data isolation
- **Hybrid search**: BM25 + vector with 42% NDCG@10 improvement over pure vector (2025 benchmarks)
- **Storage tiers**: Flexible (hot/warm/cold) for cost optimization
- **Limitation**: Less mature for complex relational queries, aggregations, JSON path queries

### Vespa vs Weaviate for Your Workload
**Vespa is the stronger candidate** because:
1. Multi-stage ranking maps directly to your 6-layer retrieval
2. Structured field indexes support your 30+ column queries
3. 8.5x throughput advantage over Elasticsearch
4. Compute-local execution eliminates network bottlenecks

**Weaviate is better for** pure vector + BM25 multi-tenant workloads without complex relational requirements. Its per-tenant shard model is elegant for tenant isolation.

**Both lack**: Full relational capabilities (JOINs, complex GROUP BY + HAVING, ACID transactions for merge operations, audit trail). You'd still need Postgres.

---

## 8. Apache Solr

### Current Status (2025)
- **Market position**: Third-ranked search engine (score 32.40) vs Elasticsearch (128.08)
- **Strengths**: Mature faceting, highlighting, synonym handling. Robust for complex text search.
- **Weaknesses**: Vector search capabilities lag behind Elasticsearch. Community and ecosystem shrinking.
- **Key users**: Legacy enterprise systems, some e-commerce (complex query precision)

### Relevance to Your Workload
**Not recommended**. Solr's vector search is less mature than Elasticsearch, Vespa, or Weaviate. Its community is declining while Vespa and Elasticsearch are gaining. There's no compelling reason to choose Solr for a new system in 2025-2026.

---

## 9. Typesense

### Capabilities
- **Hybrid search**: Keyword + vector out of the box with auto-vectorization
- **Performance**: Entire index in RAM with disk backup -- sub-millisecond latency
- **Use cases**: Document search, conversational AI, semantic search
- **Filtering**: Attribute-based filtering combined with vector queries

### Relevance to Your Workload
**Not a strong fit**. Typesense is optimized for simpler search workloads (product search, documentation). It lacks:
1. Complex aggregations (GROUP BY + HAVING)
2. Multi-stage ranking pipelines (your 6 layers)
3. Multi-tenant isolation at 30k tenant scale
4. JSON path queries
5. Mature relational data handling

Good for small-to-medium search UIs, not for your enterprise knowledge base pattern.

---

## 10. ParadeDB: The "Keep It All In Postgres" Option

### What It Is
- PostgreSQL extension adding BM25 scoring via Tantivy (Rust-based search engine)
- Combined with pgvector for vector search -- hybrid search entirely within Postgres
- ACID guarantees, transactional consistency, no sync needed

### Strengths
- Zero operational overhead from external systems
- RRF fusion of BM25 + vector natively in SQL
- Full relational capabilities (JOINs, aggregations, JSON) alongside search
- No sync lag between relational data and search index

### Limitations
- Less mature than Elasticsearch/Vespa for complex text search (synonym handling, multi-lingual stemming)
- Performance ceiling: competitive at moderate scale but may hit limits at your upper range
- Missing: typo tolerance, personalization, observability tools that purpose-built engines provide
- BM25 implementation quality is good but not battle-tested at enterprise scale

### Relevance to Your Workload
**Most interesting option for simplifying your architecture**. If ParadeDB + pgvector can handle your search quality requirements, you eliminate the entire Qdrant sync problem. The question is whether the search quality and performance ceiling are sufficient.

---

## Architecture Recommendations (Ranked)

### Option A: Postgres (Citus) + Vespa (RECOMMENDED for quality)
- **Postgres + Citus**: Relational data, ACID transactions, audit trail, complex aggregations, tenant sharding on workspace_id
- **Vespa**: All 6 retrieval layers in a single multi-stage rank profile. BM25 + vector + structured filters. 8.5x faster than ES for hybrid.
- **Sync**: CDC (Debezium) from Postgres to Vespa for search index updates
- **Pros**: Best search quality, best hybrid performance, purpose-built for multi-stage ranking
- **Cons**: Vespa has a steep learning curve, still two systems to sync

### Option B: Postgres (Citus) + Elasticsearch (RECOMMENDED for pragmatism)
- **Postgres + Citus**: Same as above
- **Elasticsearch**: BM25 + vector hybrid (RRF), rich aggregations, synonym handling, multi-lingual, proven at scale
- **Pros**: Largest ecosystem, most operational tooling, easiest to hire for
- **Cons**: Slower than Vespa for hybrid, two systems to sync

### Option C: Postgres + ParadeDB + pgvector (RECOMMENDED for simplicity)
- **Single system**: Everything in Postgres. BM25 via ParadeDB, vectors via pgvector, relational natively.
- **Citus for sharding**: Add when you outgrow single-node
- **Pros**: No sync, ACID everywhere, simplest operations
- **Cons**: Search quality ceiling may be lower. Missing advanced features (synonym handling, typo tolerance). Less battle-tested at scale.

### Option D: Postgres (Citus) + Weaviate (tenant isolation focus)
- **Weaviate**: Per-tenant shards, good hybrid search
- **Pros**: Best tenant isolation in the vector/search layer
- **Cons**: Weaker than Vespa for complex multi-stage ranking. Still two systems.

### NOT Recommended
- **Qdrant**: No native BM25 -- you'd need a third system for keyword search
- **Solr**: Declining ecosystem, weaker vector search
- **Typesense**: Too simple for your workload complexity

---

## What Real Companies Actually Use (Summary Table)

| Company | Relational DB | Search/Vector | Multi-Tenant Strategy |
|---------|--------------|---------------|----------------------|
| Notion | Postgres (sharded) | Unknown (likely internal) | workspace_id sharding |
| Figma | Postgres (vertical + horizontal sharding) | Unknown | Logical sharding at app layer |
| Shopify | Postgres | Elasticsearch/OpenSearch | Shared tables + tenant_id |
| Salesforce | Oracle | Custom (Lucene-based) | OrgID on every record, custom query optimizer |
| Spotify | Postgres (likely) | Elasticsearch + custom dense retrieval | N/A (B2C) |
| Pinterest | Custom | Custom ANN (Manas), RocksDB, Faiss | N/A (B2C) |
| Netflix | Custom | Custom vector search, Hydra multi-task | N/A (B2C) |
| Glean | Amazon RDS | Custom search index + vector embeddings | Per-customer embedding fine-tuning |
| Confluence | Postgres | Lucene/OpenSearch | Space-based isolation |

**The pattern is clear**: Every company at scale uses Postgres (or equivalent relational DB) for structured data + a separate purpose-built engine for search/vectors. Nobody runs everything in one system at enterprise scale.

---

## Bottom Line for Your Specific Workload

1. **Keep Postgres** -- it's the right choice for your relational data, audit trail, ACID transactions, and complex aggregations. Add Citus when you need horizontal sharding.

2. **Replace Qdrant with Vespa or Elasticsearch** -- Qdrant lacks BM25, which is critical for your multi-layer retrieval. Vespa is technically superior for your 6-layer pattern; Elasticsearch is more pragmatic.

3. **Consider ParadeDB as a simplification experiment** -- test whether BM25-in-Postgres meets your search quality bar. If it does, you can eliminate the external search system entirely.

4. **The sync problem is real but universal** -- every company at this scale deals with it. Debezium CDC is the standard solution. Don't let sync complexity push you toward a worse architecture.
