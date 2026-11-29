import { redirect } from "next/navigation";

/** 陪驾个人主页已取消：从服务列表进入后直接到叫车页面。 */
export default function EscortStudentHomePage() {
  redirect("/escort/student/book-instant");
}
