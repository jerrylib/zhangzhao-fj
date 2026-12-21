-- 仅写入福州站配置，不覆盖后台调整过的开通状态。
INSERT INTO "zz-city" (code, slug, name, province, enabled)
VALUES ('350100', 'fuzhou', '福州', '福建', true)
ON CONFLICT (code) DO NOTHING;
