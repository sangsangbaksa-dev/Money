# 가상 자료: 이 파일의 통신문 3장과 학교 이름은 모두 지어낸 것입니다. 실제 학교·사람과 관계없습니다.
# 테스트용 통신문 사진을 만듭니다. 실행: python3 school-notice/samples/make_samples.py
# 필요: Pillow, 한글 글꼴(WenQuanYi Zen Hei 등). 결과: samples/notice-1.png ~ notice-3.png
import os
from PIL import Image, ImageDraw, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
FONTS = ['/usr/share/fonts/truetype/wqy/wqy-zenhei.ttc', '/usr/share/fonts/truetype/nanum/NanumGothic.ttf',
         '/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc']
FONT = next(p for p in FONTS if os.path.exists(p))

NOTICES = [
    ('notice-1.png', '가상 햇살초등학교', '현장체험학습 안내 및 참가 동의서', [
        '학부모님께,',
        '3학년 학생들이 아래와 같이 현장체험학습을 갑니다.',
        '',
        '1. 날짜: 2027년 4월 16일(금) 09:00 ~ 15:00',
        '2. 장소: 가상 어린이과학관',
        '3. 준비물: 도시락, 물, 편한 운동화, 우비',
        '4. 참가비: 12,000원 (4월 9일(금) 스쿨뱅킹 출금)',
        '',
        '참가 동의서를 작성하여 4월 7일(수)까지',
        '담임 선생님께 제출해 주십시오.',
        '',
        '- - - - - - - - (자르는 선) - - - - - - - -',
        '참가 동의서   학생 이름: ________  [ ] 참가  [ ] 불참',
        '보호자 서명: ________',
    ]),
    ('notice-2.png', '가상 푸른숲초등학교', '2027학년도 1학기 방과후학교 수강 신청 안내', [
        '학부모님께,',
        '1학기 방과후학교 프로그램 수강 신청을 받습니다.',
        '',
        '1. 운영 기간: 2027년 3월 8일(월) ~ 7월 16일(금)',
        '2. 프로그램: 로봇과학, 바둑, 영어 동화, 줄넘기',
        '3. 수강료: 프로그램별 월 30,000원 (교재비 별도)',
        '4. 신청 방법: 아래 신청서를 작성하여',
        '   2027년 3월 5일(금)까지 담임 선생님께 제출',
        '',
        '※ 자유수강권 대상 가정은 수강료가 지원됩니다.',
        '   (행정실 문의)',
        '',
        '- - - - - - - - (자르는 선) - - - - - - - -',
        '수강 신청서   학생 이름: ________  희망 프로그램: ________',
    ]),
    ('notice-3.png', '가상 별빛초등학교', '겨울방학 및 개학 안내', [
        '학부모님께,',
        '즐거운 겨울방학을 보내시기 바랍니다.',
        '',
        '1. 겨울방학: 2026년 12월 31일(목) ~ 2027년 2월 1일(월)',
        '2. 개학일: 2027년 2월 2일(화) 오전 9시까지 등교',
        '3. 개학일 준비물: 방학 과제, 실내화, 필통',
        '4. 방학 중 돌봄교실은 신청한 학생만 운영합니다.',
        '',
        '이 안내문은 회신하지 않으셔도 됩니다.',
        '방학 동안 건강하고 안전하게 지내세요.',
    ]),
]


def make(fname, school, title, lines):
    W, H = 1000, 1300
    img = Image.new('RGB', (W, H), (252, 251, 247))
    d = ImageDraw.Draw(img)
    f_tag = ImageFont.truetype(FONT, 22)
    f_school = ImageFont.truetype(FONT, 28)
    f_title = ImageFont.truetype(FONT, 40)
    f_body = ImageFont.truetype(FONT, 29)
    d.rectangle([0, 0, W, 44], fill=(255, 235, 200))
    d.text((24, 9), '가상 자료 (테스트용, 실제 학교 아님)', font=f_tag, fill=(150, 80, 0))
    d.text((60, 90), '가정통신문  |  ' + school, font=f_school, fill=(60, 60, 60))
    d.text((60, 150), title, font=f_title, fill=(20, 20, 20))
    d.line([60, 215, W - 60, 215], fill=(40, 40, 40), width=3)
    y = 255
    for ln in lines:
        d.text((60, y), ln, font=f_body, fill=(30, 30, 30))
        y += 52
    d.text((W - 380, H - 110), school + '장', font=f_school, fill=(30, 30, 30))
    img.save(os.path.join(HERE, fname), optimize=True)


if __name__ == '__main__':
    for n in NOTICES:
        make(*n)
        print('made', n[0])
