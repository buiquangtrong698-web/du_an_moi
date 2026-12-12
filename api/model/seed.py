from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from .quy_dinh import Rule


DEFAULT_RULES = (
    (
        "Đổi nickname trong group",
        "Không được tự ý đổi nick name trong group",
    ),
    (
        "Không phá stream, phá game hoặc công kích thành viên",
        "Không đá stream phá game\nKhông công kích, xúc phạm hoặc nói xấu người trong làng",
    ),
    (
        "Không team-up vì tư thù cá nhân",
        "Không team-up vì tư thù cá nhân",
    ),
    (
        "Không tự ý gây tranh cãi",
        "Không tự ý giải quyết bằng cách gây tranh cãi, công kích hoặc làm ảnh hưởng đến làng",
    ),
    (
        "Liên hệ leader khi có vấn đề",
        "Bất kỳ vấn đề liên quan đến nhóm liên hệ leader (Bé Cam)",
    ),
    (
        "Thông báo trước khi rời nhóm",
        "Tự ý rời nhóm không thông báo bị ban vĩnh viễn. Ngoại lệ áp dụng trường hợp có lý do.",
    ),
)

LEGACY_RULE_TITLE = "Nội quy nhóm"
LEGACY_RULE_CONTENT = (
    "1.Không được tự ý đổi nick name trong group\n"
    "2.Không đá stream phá game\n"
    "Không công kích, xúc phạm hoặc nói xấu người trong làng\n"
    "3.Không team-up vì tư thù cá nhân\n"
    "4.Không tự ý giải quyết bằng cách gây tranh cãi, công kích hoặc làm ảnh hưởng đến làng\n"
    "5.Bất kỳ vấn đề liên quan đến nhóm liên hệ leader (Bé Cam)\n"
    "6.Tự ý rời nhóm không thông báo bị ban vĩnh viễn. Ngoại lệ áp dụng trường hợp có lý do."
)


def seed_default_rules(db: Session) -> None:
    legacy_rule = db.scalar(
        select(Rule.id).where(
            Rule.title == LEGACY_RULE_TITLE,
            Rule.content == LEGACY_RULE_CONTENT,
        )
    )
    if legacy_rule is not None:
        db.execute(delete(Rule))
    elif db.scalar(select(Rule.id).limit(1)) is not None:
        return

    db.add_all(
        [
            Rule(title=title, content=content, position=position)
            for position, (title, content) in enumerate(DEFAULT_RULES)
        ]
    )
