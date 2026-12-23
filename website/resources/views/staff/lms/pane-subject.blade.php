{{-- A subject's name, teachers and batches: of a new one, or of one that is there. --}}
<header>@isset($subject)@include('staff.lms.face', ['colourOf' => $subject])@endisset<div><h2>{{ isset($subject) ? __('About the subject') : __('New subject') }}</h2>@isset($subject)<small>{{ $subject->t('name') }}</small>@endisset</div></header>
<form method="post" action="{{ isset($subject) ? route('staff.lms.subject', $subject) : route('staff.lms.subjects') }}" data-send>
    @csrf @isset($subject)@method('PUT')@endisset
    <div class="in">
        @include('staff.lms.subject-form')
        @isset($subject)<label class="onoff"><span class="switch"><input type="checkbox" name="is_published" value="1" @checked($subject->is_published)></span><b>{{ __('Trainees can see it') }}</b></label>@endisset
    </div>
    <footer><button class="btn">{{ isset($subject) ? __('Save') : __('Add') }}</button></footer>
</form>
@isset($subject)<div class="in"><a class="btn line small" href="{{ route('staff.lms.subject.copy', $subject) }}" data-pane><x-icon name="stack"/>{{ __('Copy for a new session') }}</a></div><form class="in" method="post" action="{{ route('staff.lms.subject', $subject) }}" data-ask="{{ __(':name: delete the subject?', ['name' => $subject->t('name')]) }}">@csrf @method('DELETE')<button class="link">{{ __('Delete the subject') }}</button></form>@endisset
