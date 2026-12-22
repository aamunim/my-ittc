@if ($draft)
    <div class="note draft">
        <p>{{ __('This is your unsaved draft, from :g on :updatedat. It is not on the site until you save it.', ['updatedat' => App\Support\Local::shortDate($draft->updated_at), 'g' => App\Support\Local::digits($draft->updated_at->format('g:i A'))]) }}@if ($draft->isBehind()) {{ __('The original was changed since then: if you save, your draft takes its place.') }}@endif</p>
        <form method="post" action="{{ route('staff.drafts', $draft->subject) }}" data-confirm="{{ __('Discard the draft and go back to the saved text?') }}">@csrf @method('DELETE')<button class="link">{{ __('Discard draft') }}</button></form>
    </div>
@endif
