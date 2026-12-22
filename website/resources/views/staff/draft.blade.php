@if ($draft)
    <div class="note draft">
        <p>এটা আপনার সেভ না করা খসড়া, {{ App\Support\Local::shortDate($draft->updated_at) }} {{ App\Support\Local::digits($draft->updated_at->format('g:i A')) }}-এর। সেভ না করলে সাইটে যাবে না।@if ($draft->isBehind()) এর মধ্যে আসল লেখাটা বদলানো হয়েছে: সেভ করলে সেটার জায়গায় খসড়াটা বসবে।@endif</p>
        <form method="post" action="{{ route('staff.drafts', $draft->subject) }}" data-confirm="খসড়াটা বাদ দিয়ে সেভ করা লেখায় ফিরবেন?">@csrf @method('DELETE')<button class="link">খসড়া বাদ দিন</button></form>
    </div>
@endif
