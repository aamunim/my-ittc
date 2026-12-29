import { describe, expect, it } from "vitest";
import { parseStudentForm, studentSaveError } from "@/lib/student-form";

const COURSE = "11111111-1111-4111-8111-111111111111";
const BATCH = "22222222-2222-4222-8222-222222222222";

function form(fields: Record<string, string>): FormData {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) f.set(k, v);
  return f;
}

describe("parseStudentForm", () => {
  it("keeps an ID's case on edit", () => {
    const r = parseStudentForm(form({ student_code: "ittc-24-0153", full_name: "A", status: "active" }));
    expect(r.ok && r.value.student_code).toBe("ittc-24-0153");
  });

  it("cleans and accepts a full form", () => {
    const r = parseStudentForm(
      form({
        student_code: " ittc-24-0153 ",
        full_name: "  Student   One ",
        phone: "+880 1711-111111",
        guardian_name: "",
        guardian_phone: "01822222222",
        course_id: COURSE,
        batch_id: BATCH,
        admitted_on: "2026-01-15",
        blood_group: "ab+",
        status: "active",
      }),
      { upperCaseCode: true },
    );
    expect(r).toEqual({
      ok: true,
      value: {
        student_code: "ITTC-24-0153",
        full_name: "Student One",
        phone: "01711111111",
        guardian_name: null,
        guardian_phone: "01822222222",
        course_id: COURSE,
        batch_id: BATCH,
        admitted_on: "2026-01-15",
        blood_group: "AB+",
        status: "active",
      },
    });
  });

  it("needs a code and a name; optional fields may be empty", () => {
    const r = parseStudentForm(form({ student_code: "", full_name: "" }));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(Object.keys(r.errors).sort()).toEqual(["full_name", "student_code"]);
    expect(parseStudentForm(form({ student_code: "A1", full_name: "X" })).ok).toBe(true);
  });

  it("reads mobile numbers in Bangla digits", () => {
    const r = parseStudentForm(form({ student_code: "A1", full_name: "X", phone: "০১৭১১১১১১১১", guardian_phone: "+৮৮০১৭১১-১১১১১১" }));
    expect(r).toMatchObject({ ok: true, value: { phone: "01711111111", guardian_phone: "01711111111" } });
  });

  it("rejects bad phones, codes, dates and a batch without a course", () => {
    const r = parseStudentForm(
      form({
        student_code: "-bad",
        full_name: "X",
        phone: "1711111111",
        guardian_phone: "০১৭১১",
        batch_id: BATCH,
        admitted_on: "2026-13-45",
        status: "gone",
      }),
    );
    expect(r.ok).toBe(false);
    if (!r.ok)
      expect(Object.keys(r.errors).sort()).toEqual(
        ["admitted_on", "batch_id", "guardian_phone", "phone", "status", "student_code"].sort(),
      );
  });
});

describe("studentSaveError", () => {
  it("names the field for known database errors", () => {
    expect(studentSaveError({ code: "23505" }).field).toBe("student_code");
    expect(studentSaveError({ code: "23503" }).field).toBe("batch_id");
    expect(studentSaveError({ code: "XX000" }).field).toBeUndefined();
  });
});
