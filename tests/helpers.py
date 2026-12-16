"""测试用事件工厂。"""

from __future__ import annotations


def make_event(text: str, *, user_id: int = 20002, group_id: int = 30003, message=None, private: bool = False):
    from nonebot.adapters.onebot.v11 import GroupMessageEvent, Message, PrivateMessageEvent
    from nonebot.adapters.onebot.v11.event import Sender

    msg = message if message is not None else Message(text)
    sender = Sender(user_id=user_id, nickname="测试旅人", card="测试旅人", role="member")
    if private:
        return PrivateMessageEvent(
            time=1,
            self_id=99999,
            post_type="message",
            sub_type="friend",
            user_id=user_id,
            message_id=12,
            message=msg,
            original_message=msg,
            message_type="private",
            raw_message=text,
            font=1,
            sender=sender,
            to_me=True,
        )
    return GroupMessageEvent(
        time=1,
        self_id=99999,
        post_type="message",
        sub_type="normal",
        user_id=user_id,
        message_id=11,
        message=msg,
        original_message=msg,
        message_type="group",
        raw_message=text,
        font=1,
        sender=sender,
        to_me=False,
        group_id=group_id,
    )
