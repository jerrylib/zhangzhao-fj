-- Base login and city access. Public recruitment reads are granted in 31-discovery.sql.
BEGIN;
DO $$
BEGIN
  EXECUTE format('CREATE ROLE zz_api LOGIN PASSWORD %L',
    btrim(pg_read_file('/run/secrets/app_db_password'), E' \r\n'));
END;
$$;
GRANT CONNECT ON DATABASE zhangzhao TO zz_api;
GRANT USAGE ON SCHEMA public TO zz_api;
GRANT SELECT ON TABLE public."zz-city" TO zz_api;
COMMIT;
