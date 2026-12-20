export type Source = {
  code: string;
  name: string;
  filename: string;
  url: string;
  revision: string;
  sha256: string;
  size: number;
  format: "USJ" | "USFX";
  verseCount: number;
  noteOnly: number;
};

export const PARSER_REVISION = "usj-usfx-v4";

export const SOURCES: Record<string, Source> = {
  BSB: {
    code: "BSB", name: "Berean Standard Bible", filename: "publisher-BSB-v5.24-usj.zip",
    url: "https://github.com/BSB-publishing/bsb2usfm/releases/download/v5.24/BSB_usj.zip",
    revision: "v5.24", sha256: "f7b2cb30d4cc527532252a2b527eb41de57487d37d4d00a737c9226879e2621f",
    size: 2272559, format: "USJ", verseCount: 31086, noteOnly: 0,
  },
  WEB: {
    code: "WEB", name: "World English Bible", filename: "engwebp_usfx.zip",
    url: "https://ebible.org/Scriptures/engwebp_usfx.zip",
    revision: "snapshot-sha256", sha256: "734abede52e5a59852bfd220030c2cfe2c5e7a6601c605ad0ba31024d7a51f72",
    size: 3315844, format: "USFX", verseCount: 31103, noteOnly: 5,
  },
  KJV: {
    code: "KJV", name: "King James Version", filename: "eng-kjv_usfx.zip",
    url: "https://ebible.org/Scriptures/eng-kjv_usfx.zip",
    revision: "snapshot-sha256", sha256: "328585e4f80a7bb3f60878d8b526696fafaadad09d7d50f0d1af4222f317f915",
    size: 2825185, format: "USFX", verseCount: 31102, noteOnly: 0,
  },
  ASV: {
    code: "ASV", name: "American Standard Version", filename: "eng-asv_usfx.zip",
    url: "https://ebible.org/Scriptures/eng-asv_usfx.zip",
    revision: "snapshot-sha256", sha256: "44c54b9ae00d19b91543fa04e40761a2f49bf8e48a383de953bd4e9d49372a5d",
    size: 2888555, format: "USFX", verseCount: 31102, noteOnly: 16,
  },
  LSV: {
    code: "LSV", name: "Literal Standard Version", filename: "englsv_usfx.zip",
    url: "https://ebible.org/Scriptures/englsv_usfx.zip",
    revision: "snapshot-sha256", sha256: "1836635de72b3d25f05062a81c0569553ba73ce59db260cc6d27362d9ca012fb",
    size: 2805175, format: "USFX", verseCount: 31104, noteOnly: 0,
  },
};

export const REFERENCES: Record<string, Pick<Source, "filename" | "size" | "sha256">> = {
  BSB: {
    filename: "publisher-BSB-v5.24-usx.zip", size: 2095167,
    sha256: "f4074b1265199498114678517ae413b987d185ae4d811fa86976f5fbdbaa96fc",
  },
  WEB: {
    filename: "engwebp_vpl.zip", size: 4283511,
    sha256: "9f2e42c93b6131b8b5473815f4c1f9f8a854d86d656d653bfeb441f8d54376cd",
  },
  KJV: {
    filename: "eng-kjv_vpl.zip", size: 5227886,
    sha256: "8db5f956138a848a811f4e62b8f30ab3ef71c8d136559f919ac9ec5346b1b441",
  },
  ASV: {
    filename: "eng-asv_vpl.zip", size: 4333692,
    sha256: "7102251c55f754e4799c5803bce501b0877e632508e0ac684822e5800ca1f7be",
  },
  LSV: {
    filename: "englsv_vpl.zip", size: 4275876,
    sha256: "812da23da78227118cd737eabf42ce36d8467cb326294af4a6cbb8b8dd46b680",
  },
};
