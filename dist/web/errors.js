export class ApiError extends Error {
    status;
    code;
    /** Fields of the answer beside `error`. */
    extra;
    constructor(status, code, message, extra = {}) {
        super(message);
        this.status = status;
        this.code = code;
        this.extra = extra;
    }
}
