<span class="look">{{ __('Preview:') }}
    <button class="link" formaction="{{ $to }}" formtarget="_blank">English</button>
    <button class="link" formaction="{{ $to.(str_contains($to, '?') ? '&' : '?') }}lang=bn" formtarget="_blank">{{ __('Bangla') }}</button>
</span>
<button type="button" class="btn line" data-open-live hidden>{{ __('Live preview') }}</button>
