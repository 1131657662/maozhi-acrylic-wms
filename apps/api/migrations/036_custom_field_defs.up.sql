-- 036 (P2-3) 自定义字段定义：custom_field_defs。
-- 全局一套定义（不按货主拆字段集），7 类固定对象；field_key 同对象唯一且创建后不可改。
-- 本表只存「定义」：不建 custom_field_index、不给对象表加 custom_fields、不落任何字段值（P2-4/P2-5）。
SET SESSION lock_wait_timeout=5;

CREATE TABLE IF NOT EXISTS custom_field_defs (
  id CHAR(36) NOT NULL DEFAULT (UUID()),
  object_type VARCHAR(32) NOT NULL,
  field_key VARCHAR(40) NOT NULL,
  label VARCHAR(20) NOT NULL,
  data_type VARCHAR(16) NOT NULL,
  unit VARCHAR(16) NULL,
  decimal_places TINYINT UNSIGNED NULL,
  required TINYINT(1) NOT NULL DEFAULT 0,
  searchable TINYINT(1) NOT NULL DEFAULT 0,
  exportable TINYINT(1) NOT NULL DEFAULT 0,
  options_json JSON NULL,
  sort_order INT NOT NULL DEFAULT 0,
  active TINYINT(1) NOT NULL DEFAULT 1,
  description VARCHAR(200) NULL,
  created_at DATETIME(3) NOT NULL,
  updated_at DATETIME(3) NOT NULL,
  PRIMARY KEY(id),
  UNIQUE KEY custom_field_identity_uq(object_type,field_key),
  KEY custom_field_list(object_type,active,sort_order),
  CONSTRAINT custom_field_object_ck CHECK(
    object_type IN ('inbound_header','inbound_line','outbound_header','outbound_line','product','batch','owner')
  ),
  CONSTRAINT custom_field_key_ck CHECK(field_key REGEXP '^[a-z][a-z0-9_]{1,39}$'),
  CONSTRAINT custom_field_data_type_ck CHECK(data_type IN ('text','number','date','select','boolean')),
  CONSTRAINT custom_field_decimal_ck CHECK(
    (data_type='number' AND decimal_places IS NOT NULL AND decimal_places BETWEEN 0 AND 6)
    OR (data_type<>'number' AND decimal_places IS NULL)
  ),
  CONSTRAINT custom_field_unit_ck CHECK(data_type='number' OR unit IS NULL),
  CONSTRAINT custom_field_options_ck CHECK(
    (data_type='select' AND options_json IS NOT NULL
      AND JSON_TYPE(options_json)='ARRAY' AND JSON_LENGTH(options_json)>=1)
    OR (data_type<>'select' AND options_json IS NULL)
  ),
  CONSTRAINT custom_field_flag_ck CHECK(
    required IN (0,1) AND searchable IN (0,1) AND exportable IN (0,1) AND active IN (0,1)
  )
) ENGINE=InnoDB;
