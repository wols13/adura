CREATE FUNCTION prevent_validated_bible_release_mutation() RETURNS trigger AS $$
BEGIN
  IF OLD."status" = 'VALIDATED' THEN
    RAISE EXCEPTION 'Validated Bible releases are immutable';
  END IF;
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER immutable_validated_bible_release
BEFORE UPDATE OR DELETE ON "BibleRelease"
FOR EACH ROW EXECUTE FUNCTION prevent_validated_bible_release_mutation();

CREATE FUNCTION prevent_validated_bible_content_mutation() RETURNS trigger AS $$
DECLARE
  release_status "BibleReleaseStatus";
BEGIN
  IF TG_OP <> 'INSERT' THEN
    SELECT "status" INTO release_status FROM "BibleRelease" WHERE "id" = OLD."releaseId" FOR SHARE;
    IF release_status = 'VALIDATED' THEN
      RAISE EXCEPTION 'Validated Bible release content is immutable';
    END IF;
  END IF;
  IF TG_OP <> 'DELETE' THEN
    SELECT "status" INTO release_status FROM "BibleRelease" WHERE "id" = NEW."releaseId" FOR SHARE;
    IF release_status = 'VALIDATED' THEN
      RAISE EXCEPTION 'Validated Bible release content is immutable';
    END IF;
  END IF;
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER immutable_bible_verse
BEFORE INSERT OR UPDATE OR DELETE ON "BibleVerse"
FOR EACH ROW EXECUTE FUNCTION prevent_validated_bible_content_mutation();

CREATE TRIGGER immutable_bible_document
BEFORE INSERT OR UPDATE OR DELETE ON "BibleSourceDocument"
FOR EACH ROW EXECUTE FUNCTION prevent_validated_bible_content_mutation();

CREATE FUNCTION prevent_bible_release_event_mutation() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'Bible release audit events are append-only';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER immutable_bible_release_event
BEFORE UPDATE OR DELETE ON "BibleReleaseEvent"
FOR EACH ROW EXECUTE FUNCTION prevent_bible_release_event_mutation();
