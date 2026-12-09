export default class CustomError<
  TMessage extends string = string,
> extends Error {
  public readonly message: TMessage

  constructor(message: TMessage) {
    super(message)
    this.message = message
    this.name = "CustomError"

    if (typeof Error.captureStackTrace === "function") {
      Error.captureStackTrace(this, CustomError)
    }
  }
}
