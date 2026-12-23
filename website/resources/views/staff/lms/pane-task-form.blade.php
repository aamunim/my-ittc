<header><div><h2>{{ $task->exists ? $task->t('title') : __('New assignment') }}</h2>@isset($like)<small>{{ __('As “:title” was. Choose the last day.', ['title' => $like->t('title')]) }}</small>@endisset</div></header>
<form method="post" action="{{ route('staff.lms.task', array_filter([$task->id])) }}" enctype="multipart/form-data" data-send="stay">
    @csrf @isset($like)<input type="hidden" name="from" value="{{ $like->id }}">@endisset
    <div class="in">@include('learn.parts.task-form')</div>
    <footer><button class="btn">{{ __('Save') }}</button></footer>
</form>
