{{-- A common question: new, or one to change. --}}
@if ($faq->exists)<form id="drop" method="post" action="{{ route('staff.lms.faq.delete', $faq) }}" data-ask="{{ __('Delete the question?') }}">@csrf @method('DELETE')</form>@endif
<header><div><h2>{{ $faq->exists ? __('Common question') : __('New common question') }}</h2><small>{{ $like ? __('From a trainee\'s question. Take out names and what concerns only one person.') : __('All who learn or teach the subject see it.') }}</small></div></header>
<form method="post" action="{{ route('staff.lms.faq', $faq->id) }}" data-send>@csrf
    <div class="in">
        <label class="fld"><span>{{ __('Question (Bangla)') }}</span><input name="title" value="{{ $faq->title }}" maxlength="300" required></label>
        <label class="fld"><span>{{ __('Answer (Bangla)') }}</span><textarea name="body" rows="6" maxlength="10000" required>{{ $faq->body }}</textarea><small>{{ __('Lines that begin with a dash (-) become a list.') }}</small></label>
        <label class="fld"><span>{{ __('Question (English)') }}</span><input name="title_en" value="{{ $faq->title_en }}" maxlength="300"></label>
        <label class="fld"><span>{{ __('Answer (English)') }}</span><textarea name="body_en" rows="6" maxlength="10000">{{ $faq->body_en }}</textarea></label>
        <label class="fld"><span>{{ __('Subject') }}</span><select name="subject_id"><option value="">{{ __('About everything') }}</option>@foreach ($subjects as $s)<option value="{{ $s->id }}" @selected($faq->subject_id === $s->id)>{{ $s->t('name') }}</option>@endforeach</select></label>
        <label class="ck check"><input type="checkbox" name="is_published" value="1" @checked($faq->is_published)><span>{{ __('Trainees see it') }}</span></label>
    </div>
    <footer><button class="btn">{{ __('Save') }}</button>@if ($faq->exists)<button class="link" type="submit" form="drop">{{ __('Delete the question') }}</button>@endif</footer>
</form>
