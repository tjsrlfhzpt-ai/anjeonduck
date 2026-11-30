#!/usr/bin/env python3
"""섹션별 공유 미리보기 이미지(1200×630)를 만든다 — 2026-11-30.
카카오톡·SNS에서 어느 화면을 공유했는지 구분되도록 섹션 이름을 크게 넣는다. 캐릭터는 assets/og.png 에서 잘라 쓴다.
실행: python3 scripts/make_og.py  (Pillow·Noto Sans CJK 필요 — 만든 이미지는 저장소에 커밋, CI에서는 실행하지 않음)"""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent
BOLD = "/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc"
MED = "/usr/share/fonts/opentype/noto/NotoSansCJK-Medium.ttc"
KR = 1  # ttc 안의 한국어(KR) 글꼴 번호
BG, WHITE, SUB, ACC = (15, 23, 42), (255, 255, 255), (203, 213, 225), (245, 158, 11)

# 파일 이름: (큰 제목, 설명 두 줄, 아래 키워드)
SECTIONS = {
    "default": ("SafePlum", ["안전관리자·보건관리자를 위한", "무료 안전보건 서류 작성 도구"], "TBM · 위험성평가 · 순회점검 · 교육일지 · 법령 · 채용"),
    "tools": ("무료 작성기·도구", ["안전보건 서류를 화면에서 바로 쓰고", "A4로 인쇄·PDF 저장"], "TBM · 위험성평가 · 작업허가서 · 점검표 · 계산기"),
    "tbm": ("TBM 일지 작성기", ["작업 전 안전점검 회의 일지", "위험요인 예시 · 명단 · 서명 · 인쇄"], "무료 · 회원가입 없이 바로"),
    "risk": ("위험성평가서 작성기", ["유해·위험요인 예시와 감소대책", "재평가까지 한 장으로"], "고시 제2026-73호 반영 · 무료"),
    "laws": ("산업안전보건 법령", ["산안법 · 시행령 · 시행규칙 · 기준규칙", "중대재해처벌법 현행 전문"], "시행 예정 조문 · 개정 포인트"),
    "qa": ("고용노동부 질의회시", ["현장에서 자주 묻는 법 해석", "2,100여 건 주제별 모음"], "관련 조문 · 무료 도구 연결"),
    "brief": ("안전 브리핑·소식", ["입법예고 · 감독 · 지원사업 · 사고", "안전보건 소식을 한 줄로"], "공식 출처 원문 연결"),
    "jobs": ("안전·보건 채용정보", ["안전관리자 · 보건관리자 · EHS", "지역 · 업종 · 경력별로 찾기"], "공고 원문으로 바로 연결"),
    "resources": ("양식·파일 자료실", ["엑셀 · 워드 · PPT 양식과", "법정 서식 원본 바로가기"], "무료 내려받기"),
    "board": ("SafePlum 게시판", ["안전·보건 실무자 커뮤니티와", "Q&A 게시판"], "묻고 답하고 나누기"),
    "videos": ("안전보건 영상", ["1분 안전 상식 쇼츠와", "교육용 영상 모음"], "TBM · 교육 시간에 바로"),
}


def fit(draw, text, font_path, size, max_w):
    while size > 20:
        f = ImageFont.truetype(font_path, size, index=KR)
        if draw.textlength(text, font=f) <= max_w:
            return f
        size -= 2
    return ImageFont.truetype(font_path, size, index=KR)


def main():
    src = Image.open(ROOT / "assets/og.png").convert("RGB")
    duck = src.crop((870, 180, 1190, 520))
    out_dir = ROOT / "assets/og"
    out_dir.mkdir(exist_ok=True)
    for name, (title, lines, kw) in SECTIONS.items():
        im = Image.new("RGB", (1200, 630), BG)
        im.paste(duck, (870, 180))
        d = ImageDraw.Draw(im)
        tw = 780
        if name == "default":
            f = ImageFont.truetype(BOLD, 112, index=KR)
            d.text((72, 108), "SafePlum", font=f, fill=WHITE)
            d.text((72 + d.textlength("SafePlum", font=f) + 28, 178), "세이프플럼", font=ImageFont.truetype(BOLD, 52, index=KR), fill=ACC)
        else:
            d.text((72, 70), "SafePlum 세이프플럼", font=ImageFont.truetype(BOLD, 34, index=KR), fill=ACC)
            d.text((72, 122), title, font=fit(d, title, BOLD, 84, tw), fill=WHITE)
        f2 = ImageFont.truetype(BOLD, 38, index=KR)
        for i, ln in enumerate(lines):
            d.text((72, 262 + i * 56), ln, font=fit(d, ln, BOLD, 38, tw) if d.textlength(ln, font=f2) > tw else f2, fill=WHITE)
        d.text((72, 410), kw, font=fit(d, kw, MED, 30, tw), fill=SUB)
        d.text((72, 520), "safeplum.com", font=ImageFont.truetype(BOLD, 40, index=KR), fill=ACC)
        d.rectangle((0, 616, 1200, 630), fill=ACC)
        im.save(out_dir / f"{name}.png", optimize=True)
        print("만듦:", name)


if __name__ == "__main__":
    main()
