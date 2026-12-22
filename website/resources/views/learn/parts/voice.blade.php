{{-- A button to speak a comment. $src: the one already there. --}}
<div class="voice" data-voice data-stop="{{ __('Stop') }}" data-again="{{ __('Record again') }}" data-bad="{{ __('The microphone is not allowed.') }}">
    <button type="button" class="chip" data-talk aria-pressed="false"><x-icon name="mic"/><span>{{ __('Voice comment') }}</span></button>
    <audio controls preload="none" @if ($src ?? null) src="{{ $src }}" @else hidden @endif></audio><button type="button" class="lk" data-hush @unless ($src ?? null) hidden @endunless>{{ __('Remove the voice') }}</button>
    <input type="file" name="voice" accept="audio/*" hidden><input type="hidden" name="no_voice" value="">
</div>
@pushOnce('scripts', 'voice')<script src="{{ asset('js/learn-voice.js') }}?v={{ filemtime(public_path('js/learn-voice.js')) }}" type="module"></script>@endPushOnce
