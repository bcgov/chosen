-- Recipients (get_recipients). No new tables: the query reads subscriptions, contacts and filter
-- values. See docs/data-model.md (Recipients).
--
-- The query reads a topic's active subscriptions in id order, a batch at a time, starting after
-- the last id of the batch before. An index ending in id lets each batch start where the last
-- one stopped, instead of finding and sorting every match again. It also serves lookups by
-- (topic_id, status) alone, so it replaces that index.
--
-- Names aren't schema-qualified: Flyway's default schema is chosen, so these land there.
BEGIN;

DROP INDEX idx_subscription_topic_status;
CREATE INDEX idx_subscription_topic_status_id ON subscription (topic_id, status, id);

COMMIT;
