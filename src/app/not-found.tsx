/** an address that is not in the lab: says so in both languages, and leads to the bench */
export default function Lost() {
  return (
    <main data-lost className="alone">
      <div>
        {/* the lab's jar, unlit: a picture only, the page works without it */}
        <img src="/art/jar.webp" alt="" width={92} height={92} className="alone-jar" />
        <h1>لا توجد صفحة بهذا العنوان</h1>
        <p>المختبر كله في صفحة واحدة: الطاولة وبجانبها التجارب. قد يكون الرابط ناقصًا أو قديمًا.</p>
        <div dir="ltr" lang="en">
          <h2>There is no page at this address</h2>
          <p className="mt-2">The whole lab is one page: the bench, with the experiments beside it. The link may be incomplete or out of date.</p>
        </div>
        {/* a full load, so that the lab starts as on a first visit */}
        <a className="cta w-full" href="/">
          إلى المختبر · To the lab
        </a>
      </div>
    </main>
  );
}
