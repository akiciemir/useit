import { MAX_FILE_BYTES } from "../parse.js";
const BASE64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
export function hasUtf16Mark(data) {
    return (data[0] === 0xff && data[1] === 0xfe) || (data[0] === 0xfe && data[1] === 0xff);
}
function utf32(data, littleEndian) {
    const units = Buffer.alloc(data.length + 4);
    let size = 0;
    for (let i = 0; i < data.length; i += 4) {
        let code = i + 4 > data.length ? 0xfffd : littleEndian ? data.readUInt32LE(i) : data.readUInt32BE(i);
        if (code > 0x10ffff || (code >= 0xd800 && code <= 0xdfff))
            code = 0xfffd;
        if (code > 0xffff) {
            size = units.writeUInt16LE(0xd800 + ((code - 0x10000) >> 10), size);
            code = 0xdc00 + ((code - 0x10000) & 0x3ff);
        }
        size = units.writeUInt16LE(code, size);
    }
    return units.toString("utf16le", 0, size);
}
function utf7(data) {
    let out = "";
    let shifted = false;
    let bits = 0;
    let buffer = 0;
    let high = 0;
    for (let i = 0; i < data.length; i++) {
        const byte = data[i] ?? 0;
        const char = String.fromCharCode(byte);
        const digit = BASE64.indexOf(char);
        if (shifted) {
            if (digit >= 0) {
                buffer = (buffer << 6) | digit;
                bits += 6;
                if (bits < 16)
                    continue;
                bits -= 16;
                const unit = buffer >> bits;
                buffer &= (1 << bits) - 1;
                const isLow = unit >= 0xdc00 && unit <= 0xdfff;
                if (high)
                    out += String.fromCharCode(high);
                const paired = high !== 0 && isLow;
                high = 0;
                if (!paired && unit >= 0xd800 && unit <= 0xdbff)
                    high = unit;
                else
                    out += String.fromCharCode(unit);
                continue;
            }
            shifted = false;
            if (bits >= 6 || buffer !== 0) {
                out += "\ufffd";
                continue;
            }
            if (high && byte < 128 && char !== "+")
                out += String.fromCharCode(high);
            high = 0;
            if (char === "-")
                continue;
        }
        if (char === "+") {
            const next = data[i + 1];
            if (next === 0x2d) {
                out += "+";
                i += 1;
            }
            else if (next !== undefined && !BASE64.includes(String.fromCharCode(next))) {
                out += "\ufffd";
                i += 1;
            }
            else {
                shifted = true;
                bits = buffer = high = 0;
            }
        }
        else {
            out += byte < 128 ? char : "\ufffd";
        }
    }
    return shifted && (high || bits >= 6 || buffer !== 0) ? `${out}\ufffd` : out;
}
/** Return every text a reader could take the bytes for. UTF-8 comes first: useit itself reads that. */
export function decode(data) {
    const read = (encoding) => new TextDecoder(encoding, { ignoreBOM: true }).decode(data);
    const texts = [read("utf-8")];
    if (hasUtf16Mark(data) || data.includes(0)) {
        texts.push(read("utf-16le"), read("utf-16be"), utf32(data, true), utf32(data, false));
    }
    if (data.subarray(0, 3).toString("latin1") === "+/v")
        texts.push(utf7(data));
    return texts;
}
export function isUtf8(data) {
    try {
        // A character cut off by the size limit is not an error.
        new TextDecoder("utf-8", { fatal: true }).decode(data, { stream: data.length >= MAX_FILE_BYTES });
    }
    catch {
        return false;
    }
    return !data.includes(0);
}
