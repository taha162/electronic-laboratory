/** an address that is not in the lab: says so in both languages, and leads to the bench */
export default function Lost() {
  return (
    <main data-lost className="fixed inset-0 overflow-auto p-6">
      <div className="glass mx-auto mt-[12vh] flex max-w-md flex-col gap-4 rounded-2xl p-5 text-sm leading-relaxed">
        <h1 className="text-lg font-semibold">لا توجد صفحة بهذا العنوان</h1>
        <p>المختبر كله في صفحة واحدة: الطاولة وبجانبها التجارب. قد يكون الرابط ناقصًا أو قديمًا.</p>
        <div dir="ltr" lang="en">
          <h2 className="text-lg font-semibold">There is no page at this address</h2>
          <p className="mt-2">The whole lab is one page: the bench, with the experiments beside it. The link may be incomplete or out of date.</p>
        </div>
        {/* a full load, so that the lab starts as on a first visit */}
        <a className="btn btn-primary min-h-11 justify-center" href="/">
          إلى المختبر · To the lab
        </a>
      </div>
    </main>
  );
}
