{{-- A notice being written, with how it comes to a phone (see "data-post" in public/js/lms.js). --}}
<header><div><h2>{{ $post->exists ? __('Change the notice') : __('New notice') }}</h2></div></header>
@if ($post->exists)<form id="drop" method="post" action="{{ route('staff.lms.notice.show', $post) }}" data-ask="{{ __('Delete the notice?') }}">@csrf @method('DELETE')</form>@endif
<form method="post" action="{{ route('staff.lms.notice', array_filter([$post->id])) }}" enctype="multipart/form-data" data-send data-post>@csrf
    <div class="in">
        <label class="fld"><span>{{ __('Title') }}</span><input name="title" value="{{ old('title', $post->title) }}" maxlength="120" required data-says="title"></label>
        <label class="fld"><span>{{ __('Notice') }}</span><textarea name="body" rows="5" maxlength="5000" data-says="body">{{ old('body', $post->body) }}</textarea></label>
        <fieldset class="fld tos"><legend>{{ __('Who gets it') }}: <b data-reach>0</b></legend>
            @foreach ($choices as $key => $label)<label><input type="checkbox" name="to[]" value="{{ $key }}" data-behind="{{ $behind[$key] }}" @checked(in_array($key, old('to', $post->to ?? [])))>{{ $label }}</label>@endforeach
        </fieldset>
        <label class="fld"><span>{{ __('A PDF or picture') }}</span><input type="file" name="file" accept="application/pdf,image/jpeg,image/png,image/webp"></label>
        @if ($post->file)<p class="fld"><a href="{{ route('staff.lms.file', $post->file) }}" target="_blank" rel="noopener">{{ $post->file->name }}.{{ $post->file->ext }}</a><label class="check"><input type="checkbox" name="no_file" value="1">{{ __('Take the file away') }}</label></p>@endif
        <label class="fld"><span>{{ __('When') }}</span><select name="when"><option value="now">{{ __('Now') }}</option><option value="later" @selected(old('when', $post->goes_at ? 'later' : 'now') === 'later')>{{ __('On a day and time') }}</option></select></label>
        <label class="fld if-later"><span>{{ __('Day and time') }}</span><input type="datetime-local" name="goes_at" value="{{ old('goes_at', ($post->goes_at ?? now()->addDay()->setTime(8, 0))->format('Y-m-d\TH:i')) }}"></label>
        <label class="onoff"><span class="switch"><input type="checkbox" name="is_pinned" value="1" @checked(old('is_pinned', $post->is_pinned))></span><span><b>{{ __('Keep on top for a week') }}</b><small>{{ __('It stands on the first page of the LMS.') }}</small></span></label>
        <div class="told" aria-hidden="true"><small>{{ __("On the reader's phone") }}</small><div class="tel"><p><img src="{{ asset('img/logo.png') }}" alt="" width="30" height="28"><span><b data-shows="title"></b><small>MY ITTC</small></span></p><h4 data-shows="title"></h4><div data-shows="body"></div></div></div>
    </div>
    <footer><button class="btn" name="as" value="send"><span class="if-now">{{ __('Send now') }}</span><span class="if-later">{{ __('Send at that time') }}</span></button><button class="btn line" name="as" value="draft">{{ __('Keep as a draft') }}</button>@if ($post->exists)<button class="link" form="drop">{{ __('Delete') }}</button>@endif</footer>
</form>
