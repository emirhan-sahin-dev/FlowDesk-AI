"""Pydantic discriminated commands shared by the HTTP API and OpenAPI explorer."""

from typing import Annotated, Literal

from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    SecretStr,
    StringConstraints,
    field_validator,
    model_validator,
)

Id = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=128)]
Name = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=120)]
Title = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=250)]
Body = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=6000)]
Address = Annotated[
    str,
    StringConstraints(
        strip_whitespace=True, min_length=3, max_length=254, pattern=r"^[^\s@]+@[^\s@]+\.[^\s@]+$"
    ),
]
Channel = Literal["Web", "E-posta", "WhatsApp", "Instagram"]
Priority = Literal["normal", "high", "urgent"]


class Credentials(BaseModel):
    email: Address
    password: SecretStr = Field(min_length=1, max_length=200)


class Incoming(BaseModel):
    name: Name
    email: Address
    subject: Title
    body: Body
    channel: Channel = "Web"

    @field_validator("email")
    @classmethod
    def lower_email(cls, email):
        return email.lower()


class Order(BaseModel):
    id: Id
    product: Title
    status: Name
    amount: Name


class WebhookNew(Incoming):
    model_config = ConfigDict(extra="forbid")
    eventId: Id
    order: Order | None = None


class WebhookReply(BaseModel):
    model_config = ConfigDict(extra="forbid")
    eventId: Id
    ticketId: Id
    body: Body


class New(Incoming):
    type: Literal["new"]


class Switch(BaseModel):
    type: Literal["switch"]
    id: Id


class Message(BaseModel):
    type: Literal["message"]
    id: Id
    sender: Literal["customer", "agent", "note"] = Field(alias="from")
    body: Body


class Analyze(BaseModel):
    type: Literal["analyze"]
    id: Id


class Update(BaseModel):
    type: Literal["update"]
    id: Id
    status: Literal["open", "pending", "resolved"] | None = None
    priority: Priority | None = None
    department: Name | None = None
    assignee: str | None = Field(default=None, max_length=128)
    unread: bool | None = None

    @model_validator(mode="after")
    def nonempty(self):
        if all(
            value is None
            for value in (self.status, self.priority, self.department, self.assignee, self.unread)
        ):
            raise ValueError("Lütfen bir değişiklik seçin.")
        return self


class Task(BaseModel):
    type: Literal["task"]
    id: Id
    title: Title


class Toggle(BaseModel):
    type: Literal["toggle"]
    id: Id
    taskId: Id


class Save(BaseModel):
    id: str | None = Field(default=None, max_length=128)


class Article(Save):
    type: Literal["article"]
    title: Title
    body: str = Field(min_length=1, max_length=100_000)

    @field_validator("body")
    @classmethod
    def readable(cls, value):
        if not value.strip() or "\x00" in value:
            raise ValueError("Metin okunamadı.")
        return value.strip()


class Rule(Save):
    type: Literal["rule"]
    name: Name
    enabled: bool
    trigger: Literal["new", "negative", "urgent", "idle"]
    action: Literal["assign", "priority", "task"]
    value: Title


class Agent(Save):
    type: Literal["agent"]
    name: Name
    department: Name
    tone: Literal["friendly", "formal", "concise"]
    instructions: str = Field(default="", max_length=4000)
    enabled: bool


class Member(Save):
    type: Literal["member"]
    name: Name
    email: Address
    role: Literal["admin", "agent"]
    department: Name
    password: SecretStr | None = Field(default=None, max_length=200, exclude=True)

    @field_validator("email")
    @classmethod
    def lower_email(cls, email):
        return email.lower()


class Department(BaseModel):
    type: Literal["department"]
    name: str = Field(min_length=1, max_length=60)


class Remove(BaseModel):
    type: Literal["removeAgent", "removeArticle", "removeMember", "removeRule"]
    id: Id


Command = Annotated[
    New
    | Switch
    | Message
    | Analyze
    | Update
    | Task
    | Toggle
    | Article
    | Rule
    | Agent
    | Member
    | Department
    | Remove,
    Field(discriminator="type"),
]
